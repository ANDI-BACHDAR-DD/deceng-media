import * as ort from "onnxruntime-web/wasm";
import { cutOut, GRID, guide, stretch, surroundings } from "./matte";

export interface CutterFiles {
  model: Blob;
  wasm: Blob;
  mjs: string;
  threads: number;
}
export type CutterOrder = { files: CutterFiles } | { photo: Blob };
export type CutterAnswer = { ok: true; picture: ImageBitmap | null; outline: Uint8Array | null } | { ok: false; message: string };

/** Photos from phones have up to 200 million points. More than this shows on no screen, and would not fit into the memory of a phone. */
const LONGEST = 3600;
const scope = self as unknown as { postMessage: (answer: CutterAnswer, transfer?: Transferable[]) => void; addEventListener: (type: "message", listener: (event: MessageEvent<CutterOrder>) => void) => void };
let session: ort.InferenceSession | null = null;

async function load({ model, wasm, mjs, threads }: CutterFiles): Promise<void> {
  ort.env.wasm.wasmPaths = { mjs };
  ort.env.wasm.wasmBinary = await wasm.arrayBuffer();
  ort.env.wasm.numThreads = threads;
  // The weights are stored small and calculated with in full. This setting unfolds them once, and not for every photo.
  session = await ort.InferenceSession.create(new Uint8Array(await model.arrayBuffer()), { executionProviders: ["wasm"], graphOptimizationLevel: "all", extra: { session: { disable_quant_qdq: "1" } } });
}

function surface(width: number, height: number): OffscreenCanvasRenderingContext2D {
  const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser has no canvas for workers. A current version of Chrome, Edge, Firefox or Safari has one.");
  context.imageSmoothingQuality = "high";
  return context;
}

async function cut(photo: Blob): Promise<{ picture: ImageBitmap; outline: Uint8Array }> {
  if (!session) throw new Error("The model isn't loaded.");
  const source = await createImageBitmap(photo, { imageOrientation: "from-image" });
  const shrink = Math.min(1, LONGEST / Math.max(source.width, source.height));
  const [width, height] = [Math.round(source.width * shrink), Math.round(source.height * shrink)];
  const large = surface(width, height);
  large.drawImage(source, 0, 0, width, height);
  source.close();
  const small = surface(GRID, GRID);
  small.drawImage(large.canvas, 0, 0, GRID, GRID);
  const { data } = small.getImageData(0, 0, GRID, GRID);
  const size = GRID * GRID;
  const input = new Float32Array(size * 3);
  const rgb = [new Float32Array(size), new Float32Array(size), new Float32Array(size)];
  const gray = new Float32Array(size);
  for (let index = 0; index < size; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      const value = data[index * 4 + channel]! / 255;
      input[channel * size + index] = value - 0.5;
      rgb[channel]![index] = value;
    }
    gray[index] = 0.299 * rgb[0]![index]! + 0.587 * rgb[1]![index]! + 0.114 * rgb[2]![index]!;
  }
  const [entry, exit] = [session.inputNames[0]!, session.outputNames[0]!];
  const answer = await session.run({ [entry]: new ort.Tensor("float32", input, [1, 3, GRID, GRID]) });
  const mask = stretch(answer[exit]!.data as Float32Array);
  const pixels = large.getImageData(0, 0, width, height);
  cutOut(pixels.data, width, height, mask, guide(gray, mask, GRID, GRID), surroundings(rgb, mask, GRID, GRID));
  large.putImageData(pixels, 0, 0);
  return { picture: (large.canvas as OffscreenCanvas).transferToImageBitmap(), outline: Uint8Array.from(mask, (value) => value * 255) };
}

let line: Promise<unknown> = Promise.resolve();
scope.addEventListener("message", ({ data: order }) => {
  line = line.then(async () => {
    try {
      if ("files" in order) {
        await load(order.files);
        scope.postMessage({ ok: true, picture: null, outline: null });
      } else {
        const { picture, outline } = await cut(order.photo);
        scope.postMessage({ ok: true, picture, outline }, [picture, outline.buffer]);
      }
    } catch (problem) {
      scope.postMessage({ ok: false, message: problem instanceof Error ? problem.message : String(problem) });
    }
  });
});
