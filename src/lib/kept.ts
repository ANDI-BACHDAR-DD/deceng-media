"use client";

/** Large files that the site serves and the browser keeps: the video engine and the speech models. */
export interface Keepable {
  url: string;
  bytes: number;
}
export interface Arriving {
  done: number;
  total: number;
}
export class ArrivalError extends Error {}

const open = (name: string) => (typeof caches === "undefined" ? Promise.resolve(null) : caches.open(name).catch(() => null));

/** Whether all of these are on this device already, so that nobody is told about a download that won't happen. */
export async function isKept(cacheName: string, files: readonly Keepable[]): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  const found = await Promise.all(files.map(({ url }) => caches.match(url, { cacheName }).catch(() => undefined)));
  return found.every(Boolean);
}

/**
 * Gives back the files, from the device where they are there and from the site where not. What arrives is counted against the known
 * sizes, because servers send these files compressed and don't say how large they will be. Caches of older versions are removed.
 */
export async function keep(cacheName: string, files: readonly Keepable[], signal: AbortSignal, onArriving: (state: Arriving | null) => void): Promise<Blob[]> {
  const cache = await open(cacheName);
  const found = await Promise.all(files.map(async ({ url }) => (await cache?.match(url).catch(() => undefined))?.blob()));
  const total = files.reduce((sum, file, index) => sum + (found[index] ? 0 : file.bytes), 0);
  if (total === 0) return found as Blob[];
  let done = 0;
  onArriving({ done, total });
  try {
    const result: Blob[] = [];
    for (const [index, { url, bytes }] of files.entries()) {
      const kept = found[index];
      if (kept) {
        result.push(kept);
        continue;
      }
      const response = await fetch(url, { signal });
      if (!response.ok || !response.body) throw new ArrivalError();
      const type = response.headers.get("content-type") ?? "application/octet-stream";
      const parts: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      for (const reader = response.body.getReader(); ; ) {
        const { done: end, value } = await reader.read();
        if (end) break;
        parts.push(value as Uint8Array<ArrayBuffer>);
        size += value.length;
        done += value.length;
        onArriving({ done: Math.min(done, total), total });
      }
      if (size !== bytes) throw new ArrivalError();
      const file = new Blob(parts, { type });
      // A private window may refuse to keep it. The work goes on with the copy in memory.
      await cache?.put(url, new Response(file, { headers: { "content-type": type } })).catch(() => undefined);
      result.push(file);
    }
    const family = cacheName.slice(0, cacheName.indexOf("-") + 1);
    if (cache) for (const name of await caches.keys()) if (name.startsWith(family) && name !== cacheName) await caches.delete(name);
    return result;
  } catch (problem) {
    if (problem instanceof DOMException && problem.name === "AbortError") throw problem;
    throw new ArrivalError();
  } finally {
    onArriving(null);
  }
}
