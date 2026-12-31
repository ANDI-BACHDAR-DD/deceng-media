"use client";

import { withDensity } from "./density";
import { DPI, outputSize, SHAPES, sheet, type Frame, type Shape, type Size } from "./frame";

export type Picture = "jpg" | "png" | "webp";
export const MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif" } as const;

export interface Look {
  cutout: ImageBitmap;
  /** Null for none. */
  background: string | null;
  shape: Shape;
  frame: Frame;
}

/** Paints the photo of the settings at any size. The same function paints the preview and the file, so they can't differ. */
export function paint(context: CanvasRenderingContext2D, { cutout, background, frame }: Look, size: Size): void {
  context.clearRect(0, 0, size.width, size.height);
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, size.width, size.height);
  }
  const scale = size.width / frame.width;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(cutout, -frame.x * scale, -frame.y * scale, cutout.width * scale, cutout.height * scale);
}

function canvasOf(size: Size): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [size.width, size.height];
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser has no memory left for a picture of this size.");
  return [canvas, context];
}

const written = (canvas: HTMLCanvasElement, picture: Picture, quality: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture couldn't be written."))), MIME[picture], quality));

async function printable(blob: Blob, dpi: number): Promise<Blob> {
  return new Blob([withDensity(new Uint8Array(await blob.arrayBuffer()), dpi)], { type: blob.type });
}

/** Looks for the best quality that stays under a limit, in six steps. */
async function under(canvas: HTMLCanvasElement, limit: number): Promise<Blob> {
  let [low, high] = [0.3, 0.95];
  let best = await written(canvas, "jpg", high);
  if (best.size <= limit) return best;
  best = await written(canvas, "jpg", low);
  for (let step = 0; step < 6; step += 1) {
    const middle = (low + high) / 2;
    const blob = await written(canvas, "jpg", middle);
    if (blob.size <= limit) [low, best] = [middle, blob];
    else high = middle;
  }
  return best;
}

/** The finished picture. A few bytes stay free under a limit, because portals count differently. */
export async function finish(look: Look, picture: Picture, limit: number | null): Promise<{ blob: Blob; size: Size }> {
  const size = outputSize(look.shape, look.frame);
  const [canvas, context] = canvasOf(size);
  paint(context, look, size);
  const raw = picture === "jpg" && limit ? await under(canvas, limit * 0.97) : await written(canvas, picture, 0.93);
  canvas.width = 0;
  if (raw.type !== MIME[picture]) throw new Error("This browser can't write that format. Choose PNG or JPG.");
  return { blob: SHAPES[look.shape].cm ? await printable(raw, DPI) : raw, size };
}

/** Copies side by side on a sheet of 4R photo paper, with fine lines to cut along. */
export async function printSheet(look: Look): Promise<{ blob: Blob; copies: number }> {
  const { cm } = SHAPES[look.shape];
  if (!cm) throw new Error("Only pas foto sizes fit on a print sheet.");
  const { width, height, places, each } = sheet(cm);
  const [canvas, context] = canvasOf({ width, height });
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  const [one, brush] = canvasOf(each);
  paint(brush, { ...look, background: look.background ?? "#fff" }, each);
  context.strokeStyle = "#b8b8b8";
  for (const { x, y } of places) {
    context.drawImage(one, x, y);
    context.strokeRect(x - 0.5, y - 0.5, each.width + 1, each.height + 1);
  }
  const blob = await printable(await written(canvas, "jpg", 0.95), 300);
  one.width = canvas.width = 0;
  return { blob, copies: places.length };
}
