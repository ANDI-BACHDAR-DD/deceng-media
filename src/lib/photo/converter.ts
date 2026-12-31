"use client";

import { ArrivalError, keep } from "@/lib/kept";
import { codec, PHOTO_CACHE } from "./assets";
import type { BatchFormat, BatchOptions } from "./batch";
import type { CodecAnswer, CodecOrder } from "./codec.worker";

export interface Converted {
  blob: Blob;
  width: number;
  height: number;
}

const modules = new Map<BatchFormat, Promise<WebAssembly.Module>>();
function encoder(format: BatchFormat): Promise<WebAssembly.Module | null> {
  if (format !== "webp" && format !== "avif") return Promise.resolve(null);
  let made = modules.get(format);
  if (!made) {
    made = keep(PHOTO_CACHE, [codec(format)], new AbortController().signal, () => undefined).then(async ([file]) => WebAssembly.compile(await file!.arrayBuffer())).catch((problem: unknown) => {
      modules.delete(format);
      throw problem instanceof ArrivalError ? new Error(`The ${format === "avif" ? "AVIF" : "WebP"} encoder couldn't be fetched. Connect once, and it stays on this device.`) : problem;
    });
    modules.set(format, made);
  }
  return made;
}

/** Several photos at a time, but never so many that a phone runs out of memory. */
function room(): number {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  return Math.max(1, Math.min(memory <= 4 ? 2 : 4, (navigator.hardwareConcurrency || 2) - 1));
}

/** Workers that turn photos into other photos. One pool for each job, so that stopping it frees everything. */
export class Converter {
  private readonly idle: Worker[] = [];
  private readonly all: Worker[] = [];
  private readonly queue: ((worker: Worker) => void)[] = [];
  private count = 0;
  private closed = false;

  constructor(private readonly most = room()) {}

  private worker(): Promise<Worker> {
    const free = this.idle.pop();
    if (free) return Promise.resolve(free);
    if (this.all.length < this.most) {
      const fresh = new Worker(new URL("./codec.worker.ts", import.meta.url), { type: "module" });
      this.all.push(fresh);
      return Promise.resolve(fresh);
    }
    return new Promise((resolve) => this.queue.push(resolve));
  }
  private release(worker: Worker): void {
    const next = this.queue.shift();
    if (next) next(worker);
    else this.idle.push(worker);
  }

  async convert(photo: Blob, options: BatchOptions): Promise<Converted> {
    const compiled = await encoder(options.format);
    const worker = await this.worker();
    if (this.closed) throw new DOMException("Cancelled", "AbortError");
    const id = (this.count += 1);
    try {
      return await new Promise<Converted>((resolve, reject) => {
        const end = () => {
          worker.removeEventListener("message", hear);
          worker.removeEventListener("error", fail);
        };
        const hear = ({ data }: MessageEvent<CodecAnswer>) => {
          if (data.id !== id) return;
          end();
          if (data.ok) resolve({ blob: data.blob, width: data.width, height: data.height });
          else reject(new Error(data.message));
        };
        const fail = () => {
          end();
          reject(new Error("This photo is too large for this device."));
        };
        worker.addEventListener("message", hear);
        worker.addEventListener("error", fail);
        worker.postMessage({ id, photo, options, module: compiled } satisfies CodecOrder);
      });
    } finally {
      this.release(worker);
    }
  }

  close(): void {
    this.closed = true;
    this.all.forEach((worker) => worker.terminate());
    this.queue.splice(0);
  }
}
