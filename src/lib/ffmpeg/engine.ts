import type { FFmpeg } from "@ffmpeg/ffmpeg";
import { create } from "zustand";
import { ArrivalError, isKept, keep } from "@/lib/kept";
import { probeCommand } from "./commands";
import { parseInfo, type MediaInfo } from "./info";
import release from "./release.json";

type Core = "threads" | "single";
const BASE = `/ffmpeg/${release.version}`;
const CACHE = `engine-${release.version}`;
/** More threads than this only wait for each other in videos up to 1080p. */
const MOST_THREADS = 8;
/** A healthy engine says something at least every few seconds. */
const SILENCE_MS = 40_000;

export const ENGINE_BYTES = release.sizes;

interface EngineState {
  /** Bytes of the engine that have arrived, while it is on its way. */
  arriving: { done: number; total: number } | null;
  ready: boolean;
}
/** What the interface shows about the engine. */
export const useEngineState = create<EngineState>(() => ({ arriving: null, ready: false }));

export class EngineError extends Error {
  constructor(readonly reason: "offline" | "memory" | "failed", readonly log: string = "") {
    super({ offline: "The video engine couldn't be fetched. Connect once, and it stays on this device.", memory: "This file needs more memory than the browser allows. Try a shorter part of it.", failed: "This file couldn't be processed. It may be damaged, or of a kind the engine doesn't know." }[reason]);
    this.name = "EngineError";
  }
}
class Stuck extends Error {}
export const isAbort = (problem: unknown) => problem instanceof DOMException && problem.name === "AbortError";

let threadsBroken = false;
const chooseCore = (): Core => (!threadsBroken && typeof SharedArrayBuffer !== "undefined" && window.crossOriginIsolated ? "threads" : "single");

const wasmOf = (core: Core) => ({ url: `${BASE}/${core}/ffmpeg-core.wasm`, bytes: release.sizes[core] });

/** The engine, from the device if it is here already. The first time it is counted as it arrives. */
async function engineFile(core: Core, signal: AbortSignal): Promise<Blob> {
  try {
    const [file] = await keep(CACHE, [wasmOf(core)], signal, (arriving) => useEngineState.setState({ arriving }));
    return new Blob([await file!.arrayBuffer()], { type: "application/wasm" });
  } catch (problem) {
    throw problem instanceof ArrivalError ? new EngineError("offline") : problem;
  }
}

/** Whether an engine is on this device already, so that nobody is told about a download that won't happen. */
export async function lookForEngine(): Promise<void> {
  if (useEngineState.getState().ready || typeof caches === "undefined") return;
  if (await isKept(CACHE, [wasmOf(chooseCore())])) useEngineState.setState({ ready: true });
}

let running: { ffmpeg: FFmpeg; core: Core } | null = null;

function drop(): void {
  running?.ffmpeg.terminate();
  running = null;
}

async function start(signal: AbortSignal): Promise<{ ffmpeg: FFmpeg; core: Core }> {
  const core = chooseCore();
  if (running?.core === core) return running;
  drop();
  const file = await engineFile(core, signal);
  signal.throwIfAborted();
  const { FFmpeg: Engine } = await import("@ffmpeg/ffmpeg");
  const ffmpeg = new Engine();
  const wasm = URL.createObjectURL(file);
  try {
    await ffmpeg.load({ classWorkerURL: `${location.origin}${BASE}/worker.js`, coreURL: `${location.origin}${BASE}/${core}/ffmpeg-core.js`, wasmURL: wasm, ...(core === "threads" ? { threads: Math.min(MOST_THREADS, Math.max(2, navigator.hardwareConcurrency || 2)) } : {}) });
  } catch (problem) {
    ffmpeg.terminate();
    if (core === "threads") {
      // Some browsers promise shared memory and then refuse it. One core still works everywhere.
      threadsBroken = true;
      return start(signal);
    }
    throw new EngineError("failed", String(problem));
  } finally {
    // The threads of the engine fetch this address as well, and they start with it. After loading, nobody asks again.
    setTimeout(() => URL.revokeObjectURL(wasm), 30_000);
  }
  running = { ffmpeg, core };
  useEngineState.setState({ ready: true });
  return running;
}

/** Jobs wait for each other. Two encoders at once would take twice the memory and be no faster. */
let line: Promise<unknown> = Promise.resolve();
let count = 0;

export interface Work {
  /** Runs ffmpeg. `seconds` is the length of the result, which is what progress is measured against. */
  run: (args: string[], seconds: number, onProgress: (share: number) => void) => Promise<void>;
  probe: (path: string) => Promise<MediaInfo>;
  /** Paths under which the engine finds the files, in their order. */
  inputs: string[];
  output: (name: string) => string;
  /** Names of the files that a command has written. */
  list: () => Promise<string[]>;
  take: (path: string, type: string) => Promise<Blob>;
}

/**
 * Gives a job its files and an engine, and cleans up behind it. The files are mounted and not copied, so a video of 2 GB takes no
 * memory by itself. An abort ends the engine at once.
 */
export function withEngine<T>(files: readonly File[], signal: AbortSignal, job: (work: Work) => Promise<T>): Promise<T> {
  const attempt = async (): Promise<T> => {
    signal.throwIfAborted();
    const { ffmpeg, core } = await start(signal);
    const id = (count += 1);
    const [folder, results] = [`/in${id}`, `/out${id}`];
    let heard = Date.now();
    let lines: string[] = [];
    let report: ((share: number) => void) | null = null;
    let length = 0;
    const onLog = ({ message }: { message: string }) => {
      heard = Date.now();
      lines = [...lines.slice(-30), message];
    };
    const onTime = ({ time }: { time: number }) => {
      heard = Date.now();
      if (length > 0 && time > 0) report?.(Math.min(0.995, time / 1_000_000 / length));
    };
    let fail: (problem: unknown) => void = () => undefined;
    const broken = new Promise<never>((_, reject) => {
      fail = reject;
    });
    broken.catch(() => undefined);
    const stop = () => {
      drop();
      fail(new DOMException("Cancelled", "AbortError"));
    };
    signal.addEventListener("abort", stop, { once: true });
    const guard = <V,>(work: Promise<V>) => Promise.race([work, broken]);
    let busy = false;
    const watch = setInterval(() => {
      if (!busy || core !== "threads" || Date.now() - heard < SILENCE_MS) return;
      threadsBroken = true;
      drop();
      fail(new Stuck());
    }, 2000);
    ffmpeg.on("log", onLog);
    ffmpeg.on("progress", onTime);
    // Names from phones hold spaces, quotes and emoji. Numbers can't be misread by a command line.
    const named = files.map((file, index) => ({ name: `${index}${/\.[a-z0-9]{1,5}$/i.exec(file.name)?.[0].toLowerCase() ?? ""}`, data: file }));
    try {
      await guard(ffmpeg.createDir(folder));
      await guard(ffmpeg.createDir(results));
      await guard(ffmpeg.mount("WORKERFS" as Parameters<FFmpeg["mount"]>[0], { blobs: named }, folder));
      const work: Work = {
        inputs: named.map(({ name }) => `${folder}/${name}`),
        output: (name) => `${results}/${name}`,
        list: async () => (await guard(ffmpeg.listDir(results))).filter((node) => !node.isDir).map((node) => node.name),
        async run(args, seconds, onProgress) {
          [report, length, heard, lines, busy] = [onProgress, seconds, Date.now(), [], true];
          const code = await guard(ffmpeg.exec(["-hide_banner", "-nostdin", ...args])).finally(() => {
            [report, busy] = [null, false];
          });
          if (code !== 0) throw new EngineError(lines.some((text) => /cannot allocate|out of memory/i.test(text)) ? "memory" : "failed", lines.join("\n"));
          onProgress(1);
        },
        async probe(path) {
          const answer = `${results}/info.json`;
          const code = await guard(ffmpeg.ffprobe(probeCommand(path, answer)));
          if (code !== 0) throw new EngineError("failed", lines.join("\n"));
          const text = await guard(ffmpeg.readFile(answer, "utf8"));
          return parseInfo(String(text));
        },
        async take(path, type) {
          const data = await guard(ffmpeg.readFile(path));
          await guard(ffmpeg.deleteFile(path));
          if (typeof data === "string" || data.length === 0) throw new EngineError("failed", lines.join("\n"));
          return new Blob([data as Uint8Array<ArrayBuffer>], { type });
        },
      };
      return await job(work);
    } catch (problem) {
      if (problem instanceof Stuck) return attempt();
      if (problem instanceof Error && /RuntimeError|memory access|table index|OOM|out of memory/i.test(problem.message)) {
        // After a crash, the memory of the engine can't be trusted.
        drop();
        throw new EngineError("memory", problem.message);
      }
      throw problem;
    } finally {
      clearInterval(watch);
      signal.removeEventListener("abort", stop);
      ffmpeg.off("log", onLog);
      ffmpeg.off("progress", onTime);
      if (running?.ffmpeg === ffmpeg) {
        await ffmpeg.unmount(folder).catch(() => undefined);
        await ffmpeg.deleteDir(folder).catch(() => undefined);
        for (const node of await ffmpeg.listDir(results).catch(() => [])) if (!node.isDir) await ffmpeg.deleteFile(`${results}/${node.name}`).catch(() => undefined);
        await ffmpeg.deleteDir(results).catch(() => undefined);
      }
    }
  };
  const next = line.then(attempt, attempt);
  line = next.catch(() => undefined);
  return next;
}
