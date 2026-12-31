import makeAvif from "@jsquash/avif/codec/enc/avif_enc.js";
import { defaultOptions as avifDefaults } from "@jsquash/avif/meta.js";
import makeWebp from "@jsquash/webp/codec/enc/webp_enc_simd.js";
import { defaultOptions as webpDefaults } from "@jsquash/webp/meta.js";
import { steps, type BatchOptions } from "./batch";

export interface CodecOrder {
  id: number;
  photo: Blob;
  options: BatchOptions;
  /** The encoder, for the formats that need one. */
  module: WebAssembly.Module | null;
}
export type CodecAnswer = { id: number } & ({ ok: true; blob: Blob; width: number; height: number } | { ok: false; message: string });

const scope = self as unknown as { postMessage: (answer: CodecAnswer) => void; addEventListener: (type: "message", listener: (event: MessageEvent<CodecOrder>) => void) => void };

type Start = { noInitialRun: true; instantiateWasm: (imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance) => void) => WebAssembly.Exports };
const from = (module: WebAssembly.Module): Start => ({
  noInitialRun: true,
  instantiateWasm(imports, done) {
    const instance = new WebAssembly.Instance(module, imports);
    done(instance);
    return instance.exports;
  },
});
let avif: ReturnType<typeof makeAvif> | null = null;
let webp: ReturnType<typeof makeWebp> | null = null;

function surface(width: number, height: number): OffscreenCanvasRenderingContext2D {
  const context = new OffscreenCanvas(width, height).getContext("2d");
  if (!context) throw new Error("This browser has no canvas for workers. A current version of Chrome, Edge, Firefox or Safari has one.");
  context.imageSmoothingQuality = "high";
  return context;
}

/** A new picture is painted from the old one, so nothing but its points gets across: no place, no time, no camera. */
async function convert({ photo, options, module }: CodecOrder): Promise<{ blob: Blob; width: number; height: number }> {
  const { format, quality, most } = options;
  const bitmap = await createImageBitmap(photo, { imageOrientation: "from-image" });
  let source: CanvasImageSource = bitmap;
  let context: OffscreenCanvasRenderingContext2D | null = null;
  for (const { width, height } of steps(bitmap, most)) {
    context = surface(width, height);
    // JPG has no transparency, and black would show through.
    if (format === "jpg") {
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(source, 0, 0, width, height);
    source = context.canvas;
  }
  bitmap.close();
  const { canvas } = context!;
  const { width, height } = canvas;
  if (format === "jpg" || format === "png") return { blob: await canvas.convertToBlob({ type: format === "jpg" ? "image/jpeg" : "image/png", quality: quality / 100 }), width, height };
  if (!module) throw new Error("The encoder is missing.");
  const { data } = context!.getImageData(0, 0, width, height);
  if (format === "avif") {
    avif ??= makeAvif(from(module));
    const made = (await avif).encode(new Uint8Array(data.buffer), width, height, { ...avifDefaults, quality, speed: 8 });
    if (!made) throw new Error("This photo couldn't be written as AVIF.");
    return { blob: new Blob([new Uint8Array(made)], { type: "image/avif" }), width, height };
  }
  webp ??= makeWebp(from(module));
  const made = (await webp).encode(data, width, height, { ...webpDefaults, quality });
  if (!made) throw new Error("This photo couldn't be written as WebP.");
  return { blob: new Blob([new Uint8Array(made)], { type: "image/webp" }), width, height };
}

scope.addEventListener("message", async ({ data: order }) => {
  try {
    scope.postMessage({ id: order.id, ok: true, ...(await convert(order)) });
  } catch (problem) {
    scope.postMessage({ id: order.id, ok: false, message: problem instanceof DOMException ? "This browser can't open this photo." : problem instanceof Error ? problem.message : String(problem) });
  }
});
