"use client";

import { create } from "zustand";
import { decodeCommand } from "@/lib/ffmpeg/commands";
import { withEngine } from "@/lib/ffmpeg/engine";
import { ArrivalError, isKept, keep, type Arriving, type Keepable } from "@/lib/kept";
import { detect, listen, type Ear, type Heard, type Language, type Recording } from "./listen";
import release from "./release.json";
import { levelsOf, RATE, toFloat } from "./sound";
import type { Answer, Chip, LoadOrder, Order } from "./whisper.worker";
import type { Segment } from "@/lib/database.types";

export type Model = keyof typeof release.models;
const BASE = `/speech/${release.version}/`;
const CACHE = `speech-${release.version}`;
const CHECK = { url: "/example/check.pcm", word: "country" };
/** Set on this device when its graphics chip failed, so that nobody waits for that twice. */
const CHIP_KEY = "deceng-media-speech-chip";

export const useSpeechState = create<{ arriving: Arriving | null }>(() => ({ arriving: null }));

function filesOf(model: Model, chip: Chip): Keepable[] {
  const parts = release.models[model];
  return [
    { url: `${BASE}${release.runtime[chip].file}.wasm`, bytes: release.runtime[chip].bytes },
    ...[...parts.common, ...parts[chip]].map(({ path, bytes }) => ({ url: `${BASE}${model}/${path}`, bytes })),
  ];
}

let chosen: Promise<Chip> | null = null;
/** The graphics chip, if it can calculate with 16-bit numbers. Without them the model would be twice as large and hardly faster. */
export function chooseChip(): Promise<Chip> {
  chosen ??= (async (): Promise<Chip> => {
    try {
      if (localStorage.getItem(CHIP_KEY) === "cpu") return "cpu";
    } catch {
      // Without storage, the choice is made anew each time.
    }
    const { gpu } = navigator as Navigator & { gpu?: { requestAdapter: (options?: object) => Promise<{ features: ReadonlySet<string>; info?: { isFallbackAdapter?: boolean } } | null> } };
    const adapter = await gpu?.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
    return adapter?.features.has("shader-f16") && !adapter.info?.isFallbackAdapter ? "gpu" : "cpu";
  })();
  return chosen;
}
function giveUpOnGpu(): void {
  chosen = Promise.resolve("cpu");
  try {
    localStorage.setItem(CHIP_KEY, "cpu");
  } catch {
    // It holds for this visit.
  }
}

/** What a visitor has to download for a model, and whether it is here already. */
export async function modelStatus(model: Model): Promise<{ bytes: number; kept: boolean; chip: Chip }> {
  const chip = await chooseChip();
  const files = filesOf(model, chip);
  return { bytes: files.reduce((sum, file) => sum + file.bytes, 0), kept: await isKept(CACHE, files), chip };
}

interface Session {
  worker: Worker;
  model: Model;
  chip: Chip;
  ask: (order: Order, transfer?: Transferable[]) => Promise<Heard | number | null>;
  fail: (problem: unknown) => void;
}
let session: Session | null = null;

function close(problem: unknown = new DOMException("Cancelled", "AbortError")): void {
  session?.fail(problem);
  session?.worker.terminate();
  session = null;
}

function begin(model: Model, chip: Chip): Session {
  const worker = new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, { resolve: (value: Heard | number | null) => void; reject: (problem: unknown) => void }>();
  let count = 0;
  const fail = (problem: unknown) => {
    waiting.forEach(({ reject }) => reject(problem));
    waiting.clear();
  };
  worker.addEventListener("message", ({ data }: MessageEvent<Answer>) => {
    const one = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.ok) one?.resolve(data.value);
    else one?.reject(new Error(data.message));
  });
  worker.addEventListener("error", (event) => fail(new Error(event.message || "The speech model stopped.")));
  return {
    worker,
    model,
    chip,
    fail,
    ask: (order, transfer = []) =>
      new Promise((resolve, reject) => {
        const id = (count += 1);
        waiting.set(id, { resolve, reject });
        worker.postMessage({ id, order }, transfer);
      }),
  };
}

async function start(model: Model, signal: AbortSignal): Promise<Session> {
  const chip = await chooseChip();
  if (session?.model === model && session.chip === chip) return session;
  close();
  const wanted = filesOf(model, chip);
  const files = await keep(CACHE, wanted, signal, (arriving) => useSpeechState.setState({ arriving }));
  const check = chip === "gpu" ? { samples: new Int16Array(await (await fetch(CHECK.url, { signal })).arrayBuffer()), word: CHECK.word } : null;
  signal.throwIfAborted();
  const mine = begin(model, chip);
  session = mine;
  const threads = window.crossOriginIsolated ? Math.min(8, Math.max(1, (navigator.hardwareConcurrency || 2) - (navigator.hardwareConcurrency > 4 ? 1 : 0))) : 1;
  const runtime = `${location.origin}${BASE}${release.runtime[chip].file}`;
  const order: LoadOrder = { kind: "load", model, chip, threads, folder: BASE, files: wanted.map(({ url }, index) => ({ url, file: files[index]! })), runtime: { mjs: `${runtime}.mjs`, wasm: `${runtime}.wasm` }, check };
  try {
    await mine.ask(order);
    return mine;
  } catch (problem) {
    if (session === mine) close(problem);
    signal.throwIfAborted();
    if (chip === "cpu") throw problem;
    giveUpOnGpu();
    return start(model, signal);
  }
}

/** Listens through the worker. When the graphics chip breaks down on the way, the processor goes on from the same place. */
function ear(model: Model, signal: AbortSignal): Ear {
  const ask = async (make: () => { order: Order; transfer: Transferable[] }): Promise<Heard | number | null> => {
    const now = await start(model, signal);
    const { order, transfer } = make();
    try {
      return await now.ask(order, transfer);
    } catch (problem) {
      signal.throwIfAborted();
      if (now.chip === "cpu") throw problem;
      close(problem);
      giveUpOnGpu();
      return ask(make);
    }
  };
  // The sound is copied, because it has to be here still if it is needed a second time.
  const with_ = (sound: Float32Array<ArrayBuffer>, order: (copy: Float32Array<ArrayBuffer>) => Order) => ask(() => {
    const copy = sound.slice();
    return { order: order(copy), transfer: [copy.buffer] };
  });
  return {
    hear: async (sound, language) => (await with_(sound, (copy) => ({ kind: "hear", sound: copy, language }))) as Heard,
    lean: async (sound) => (await with_(sound, (copy) => ({ kind: "lean", sound: copy }))) as number,
  };
}

/** The sound of any file at 16 kHz, in pieces that the browser can keep outside of the memory of the page. An hour is 115 MB. */
async function decode(file: File, signal: AbortSignal, onProgress: (share: number) => void): Promise<Recording> {
  const pieces = await withEngine([file], signal, async (work) => {
    const info = await work.probe(work.inputs[0]!);
    if (!info.audio) throw new Error("There is no sound in this file.");
    await work.run(decodeCommand(work.inputs[0]!, work.output("%05d.pcm")), info.duration, onProgress);
    const out: Blob[] = [];
    for (const name of (await work.list()).filter((one) => one.endsWith(".pcm")).sort()) out.push(await work.take(work.output(name), "application/octet-stream"));
    return out;
  });
  const starts: number[] = [];
  const levels: Float32Array[] = [];
  let total = 0;
  for (const piece of pieces) {
    starts.push(total);
    total += piece.size / 2;
    levels.push(levelsOf(new Int16Array(await piece.arrayBuffer())));
  }
  const all = new Float32Array(levels.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of levels) {
    all.set(part, at);
    at += part.length;
  }
  return {
    duration: total / RATE,
    levels: all,
    async read(from, seconds) {
      const [first, last] = [Math.max(0, Math.round(from * RATE)), Math.min(total, Math.round((from + seconds) * RATE))];
      const out = new Int16Array(Math.max(0, last - first));
      for (const [index, piece] of pieces.entries()) {
        const begin_ = starts[index]!;
        const [low, high] = [Math.max(first, begin_), Math.min(last, begin_ + piece.size / 2)];
        if (low < high) out.set(new Int16Array(await piece.slice((low - begin_) * 2, (high - begin_) * 2).arrayBuffer()), low - first);
      }
      return toFloat(out);
    },
  };
}

export interface Progress {
  label: string;
  share: number;
}

/** From a file to words. What is written so far arrives as it is heard. */
export async function transcribe(file: File, model: Model, language: Language | "auto", signal: AbortSignal, onProgress: (progress: Progress) => void, onHeard: (segments: Segment[], language: Language, duration: number) => void): Promise<void> {
  const stop = () => close();
  signal.addEventListener("abort", stop, { once: true });
  try {
    onProgress({ label: "Reading the sound", share: 0 });
    const recording = await decode(file, signal, (share) => onProgress({ label: "Reading the sound", share }));
    signal.throwIfAborted();
    onProgress({ label: "Waking the speech model", share: 0 });
    await start(model, signal);
    const mine = ear(model, signal);
    if (language === "auto") onProgress({ label: "Finding the language", share: 0 });
    const spoken = language === "auto" ? await detect(recording, mine) : language;
    onHeard([], spoken, recording.duration);
    onProgress({ label: "Listening", share: 0 });
    await listen(recording, mine, spoken, (segments, at) => {
      if (segments.length > 0) onHeard(segments, spoken, recording.duration);
      onProgress({ label: "Listening", share: at / recording.duration });
    }, signal);
  } catch (problem) {
    if (problem instanceof ArrivalError) throw new Error("The speech model couldn't be fetched. Connect once, and it stays on this device.");
    throw problem;
  } finally {
    signal.removeEventListener("abort", stop);
  }
}
