import { env } from "@huggingface/transformers";
import type { Ear, Heard, Language } from "./listen";
import { toFloat } from "./sound";
import { loadWhisper } from "./whisper";

export type Chip = "cpu" | "gpu";
export interface LoadOrder {
  kind: "load";
  model: string;
  chip: Chip;
  threads: number;
  /** Addresses and contents of everything the model needs. */
  files: { url: string; file: Blob }[];
  folder: string;
  runtime: { mjs: string; wasm: string };
  /** A sentence whose words are known. Some graphics chips calculate wrongly without saying so. */
  check: { samples: Int16Array; word: string } | null;
}
export type Order = LoadOrder | { kind: "hear"; sound: Float32Array<ArrayBuffer>; language: Language } | { kind: "lean"; sound: Float32Array<ArrayBuffer> };
export type Answer = { id: number } & ({ ok: true; value: Heard | number | null } | { ok: false; message: string });

/** An ordinary processor needs two seconds for the five seconds of the test sentence. */
const SLOW_MS = 3000;

const scope = self as unknown as { postMessage: (answer: Answer) => void; addEventListener: (type: "message", listener: (event: MessageEvent<{ id: number; order: Order }>) => void) => void };
let ear: Ear | null = null;

async function load(order: LoadOrder): Promise<null> {
  const files = new Map(order.files.map(({ url, file }) => [new URL(url, self.location.origin).pathname, file]));
  const runtime = files.get(new URL(order.runtime.wasm, self.location.origin).pathname);
  const wasm = env.backends.onnx.wasm;
  if (!wasm || !runtime) throw new Error("The speech runtime is missing.");
  wasm.wasmPaths = order.runtime;
  wasm.wasmBinary = await runtime.arrayBuffer();
  wasm.numThreads = order.threads;
  const local: typeof fetch = async (input) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), self.location.origin);
    const file = files.get(pathname);
    return file ? new Response(file, { headers: { "content-length": String(file.size) } }) : new Response(null, { status: 404 });
  };
  const fresh = await loadWhisper({ folder: order.folder, name: order.model, device: order.chip === "gpu" ? "webgpu" : "wasm", fetch: local });
  if (order.check) {
    await fresh.hear(toFloat(order.check.samples), "en");
    // The first time, the programs for the chip are made. The second time shows how fast it is.
    const begun = performance.now();
    const { segments } = await fresh.hear(toFloat(order.check.samples), "en");
    if (performance.now() - begun > SLOW_MS) throw new Error("The graphics chip is slower than the processor.");
    if (!segments.some(({ text }) => text.toLowerCase().includes(order.check!.word))) throw new Error("The graphics chip got the test sentence wrong.");
  }
  ear = fresh;
  return null;
}

/** One order after the other: the model can only listen to one thing at a time. */
let line: Promise<unknown> = Promise.resolve();
scope.addEventListener("message", ({ data: { id, order } }) => {
  line = line.then(async () => {
    try {
      let value: Heard | number | null;
      if (order.kind === "load") value = await load(order);
      else if (!ear) throw new Error("The model isn't loaded.");
      else value = order.kind === "hear" ? await ear.hear(order.sound, order.language) : await ear.lean(order.sound);
      scope.postMessage({ id, ok: true, value });
    } catch (problem) {
      scope.postMessage({ id, ok: false, message: problem instanceof Error ? problem.message : String(problem) });
    }
  });
});
