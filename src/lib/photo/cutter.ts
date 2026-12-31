"use client";

import { ArrivalError, isKept, keep, type Arriving } from "@/lib/kept";
import { CUTTER, PHOTO_CACHE, RUNTIME, RUNTIME_CACHE, RUNTIME_SCRIPT } from "./assets";
import { GRID } from "./matte";
import type { CutterAnswer, CutterOrder } from "./cutter.worker";

/** A subject without its background, and its outline on a small grid. */
export interface Cut {
  picture: ImageBitmap;
  outline: Uint8Array;
}
export const OUTLINE = GRID;

let worker: Worker | null = null;
let ready: Promise<Worker> | null = null;

function drop(): void {
  worker?.terminate();
  worker = null;
  ready = null;
}

/** The worker answers in the order it is asked, and this file asks one thing at a time. */
function ask(target: Worker, order: CutterOrder, signal: AbortSignal): Promise<Extract<CutterAnswer, { ok: true }>> {
  return new Promise((resolve, reject) => {
    const end = () => {
      target.removeEventListener("message", hear);
      target.removeEventListener("error", fail);
      signal.removeEventListener("abort", stop);
    };
    const hear = ({ data }: MessageEvent<CutterAnswer>) => {
      end();
      if (data.ok) resolve(data);
      else reject(new Error(data.message));
    };
    const fail = (event: ErrorEvent) => {
      end();
      drop();
      reject(new Error(event.message || "The model stopped. The photo may be too large for this device."));
    };
    const stop = () => {
      end();
      drop();
      reject(new DOMException("Cancelled", "AbortError"));
    };
    target.addEventListener("message", hear);
    target.addEventListener("error", fail);
    signal.addEventListener("abort", stop, { once: true });
    target.postMessage(order);
  });
}

export async function cutterStatus(): Promise<{ kept: boolean; bytes: number }> {
  const [model, runtime] = await Promise.all([isKept(PHOTO_CACHE, [CUTTER]), isKept(RUNTIME_CACHE, [RUNTIME])]);
  return { kept: model && runtime, bytes: (model ? 0 : CUTTER.bytes) + (runtime ? 0 : RUNTIME.bytes) };
}

async function start(signal: AbortSignal, onArriving: (state: Arriving | null) => void): Promise<Worker> {
  const { bytes: total } = await cutterStatus();
  let before = 0;
  const count = (state: Arriving | null) => state && onArriving({ done: before + state.done, total: Math.max(total, before + state.total) });
  const [wasm] = await keep(RUNTIME_CACHE, [RUNTIME], signal, count);
  before = Math.max(0, total - CUTTER.bytes);
  const [model] = await keep(PHOTO_CACHE, [CUTTER], signal, count);
  onArriving(null);
  signal.throwIfAborted();
  const mine = new Worker(new URL("./cutter.worker.ts", import.meta.url), { type: "module" });
  worker = mine;
  const threads = window.crossOriginIsolated ? Math.min(8, Math.max(1, navigator.hardwareConcurrency || 1)) : 1;
  await ask(mine, { files: { model: model!, wasm: wasm!, mjs: `${location.origin}${RUNTIME_SCRIPT}`, threads } }, signal);
  return mine;
}

let line: Promise<unknown> = Promise.resolve();

/** Cuts out what a photo is about. The photo stays in this tab. */
export function cutPhoto(photo: Blob, signal: AbortSignal, onStep: (step: { label: string; arriving: Arriving | null }) => void): Promise<Cut> {
  const work = async (): Promise<Cut> => {
    signal.throwIfAborted();
    onStep({ label: "Waking the model", arriving: null });
    ready ??= start(signal, (arriving) => onStep({ label: arriving ? "Fetching the photo model" : "Waking the model", arriving }));
    let target: Worker;
    try {
      target = await ready;
    } catch (problem) {
      drop();
      throw problem instanceof ArrivalError ? new Error("The photo model couldn't be fetched. Connect once, and it stays on this device.") : problem;
    }
    onStep({ label: "Finding the outline", arriving: null });
    const { picture, outline } = await ask(target, { photo }, signal);
    if (!picture || !outline) throw new Error("The model gave no answer. Try again.");
    return { picture, outline };
  };
  const next = line.then(work, work);
  line = next.catch(() => undefined);
  return next;
}
