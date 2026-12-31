import { existsSync, readFileSync } from "node:fs";
import * as ort from "onnxruntime-web/wasm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { distinct, steps } from "@/lib/photo/batch";
import { withDensity } from "@/lib/photo/density";
import { NO_TRACES, readTraces } from "@/lib/photo/exif";
import { centered, dots, fitWidth, hold, outputSize, portrait, sheet, zoomed } from "@/lib/photo/frame";
import { blur, cutOut, GRID, guide, stretch, surroundings } from "@/lib/photo/matte";
import release from "@/lib/photo/release.json";
import speech from "@/lib/speech/release.json";

const PHOTO = { width: 1200, height: 1600 };

describe("pas foto", () => {
  it("has the size of its paper at 600 dpi", () => {
    expect(dots(2.54, 300)).toBe(300);
    expect(outputSize("3x4", { width: 1, height: 1 })).toEqual({ width: 709, height: 945 });
    expect(outputSize("4x6", { width: 1, height: 1 })).toEqual({ width: 945, height: 1417 });
    expect(outputSize("2x3", { width: 1, height: 1 })).toEqual({ width: 472, height: 709 });
    expect(outputSize("original", { width: 8000, height: 2000 })).toEqual({ width: 4096, height: 1024 });
  });
  it.each([[3 / 4], [4 / 6], [1]])("keeps the ratio %f whatever is done to the frame", (ratio) => {
    let frame = centered(PHOTO, ratio);
    expect(frame.width).toBeLessThanOrEqual(PHOTO.width + 1e-6);
    expect(frame.height).toBeLessThanOrEqual(PHOTO.height + 1e-6);
    for (const factor of [1.3, 0.5, 4, 0.1, 2]) {
      frame = zoomed(frame, factor, PHOTO, ratio);
      expect(frame.width / frame.height).toBeCloseTo(ratio, 6);
    }
  });
  it("grows and shrinks around its middle", () => {
    const frame = { x: 300, y: 300, width: 300, height: 400 };
    const near = zoomed(frame, 2, PHOTO, 3 / 4);
    expect([near.x + near.width / 2, near.y + near.height / 2]).toEqual([450, 500]);
  });
  it("never shows where the photo cut off the body, and never loses the photo", () => {
    expect(hold({ x: 0, y: 1500, width: 600, height: 800 }, PHOTO, 3 / 4).y).toBe(800);
    const lost = hold({ x: 9000, y: -9000, width: 600, height: 800 }, PHOTO, 3 / 4);
    expect(lost.x).toBeLessThan(PHOTO.width);
    expect(lost.y + lost.height).toBeGreaterThan(0);
  });

  const [columns, rows] = [120, 160];
  const draw = (inside: (x: number, y: number) => boolean) => Uint8Array.from({ length: columns * rows }, (_, index) => (inside(index % columns, Math.floor(index / columns)) ? 255 : 0));
  // A head of 36 × 48 points in a place off the middle, a neck, and shoulders.
  const person = (x: number, y: number) => ((x - 70) / 18) ** 2 + ((y - 50) / 24) ** 2 < 1 || (Math.abs(x - 70) < 9 && y > 65 && y < 90) || (y >= 86 && Math.abs(x - 70) < 14 + (y - 86) * 3);
  it("finds the head and leaves air above it", () => {
    const frame = portrait(draw(person), columns, rows, PHOTO, 3 / 4)!;
    expect(frame).not.toBeNull();
    expect((frame.x + frame.width / 2) / 10).toBeGreaterThan(67);
    expect((frame.x + frame.width / 2) / 10).toBeLessThan(73);
    expect(frame.y / 10).toBeLessThan(26);
    expect(frame.y / 10).toBeGreaterThan(5);
    // The head takes between a third and two thirds of the height, as on an official photo.
    expect(480 / frame.height).toBeGreaterThan(0.33);
    expect(480 / frame.height).toBeLessThan(0.66);
  });
  it("doesn't take a cup or an empty photo for a person", () => {
    expect(portrait(draw((x, y) => Math.abs(x - 60) < 30 && Math.abs(y - 80) < 30), columns, rows, PHOTO, 3 / 4)).toBeNull();
    expect(portrait(draw(() => false), columns, rows, PHOTO, 3 / 4)).toBeNull();
  });
  it.each([[[3, 4], 9], [[4, 6], 4], [[2, 3], 18]] as const)("fits %j cm onto 4R paper %i times", (cm, copies) => {
    const { width, height, places, each } = sheet([...cm]);
    expect(places).toHaveLength(copies);
    for (const [index, { x, y }] of places.entries()) {
      expect(x).toBeGreaterThan(0);
      expect(y).toBeGreaterThan(0);
      expect(x + each.width).toBeLessThan(width);
      expect(y + each.height).toBeLessThan(height);
      for (const other of places.slice(index + 1)) expect(Math.abs(other.x - x) >= each.width || Math.abs(other.y - y) >= each.height).toBe(true);
    }
  });
});

describe("the size on paper", () => {
  it.each(["jpeg", "png"] as const)("is written into a %s that stays readable", async (format) => {
    const raw = await sharp({ create: { width: 60, height: 80, channels: 3, background: "#DB1514" } })[format]().toBuffer();
    const made = withDensity(new Uint8Array(raw), 600);
    const info = await sharp(Buffer.from(made)).metadata();
    expect(info).toMatchObject({ width: 60, height: 80, density: 600 });
    await expect(sharp(Buffer.from(made)).raw().toBuffer()).resolves.toHaveLength(60 * 80 * 3);
  });
  it("leaves other formats alone", () => {
    expect([...withDensity(Uint8Array.of(1, 2, 3), 600)]).toEqual([1, 2, 3]);
  });
});

describe("what a photo tells", () => {
  const exif = { IFD0: { Make: "samsung", Model: "SM-S928B", DateTime: "2026:12:30 14:05:11" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "7/1 46/1 1704/100", GPSLongitudeRef: "E", GPSLongitude: "110/1 22/1 3900/100" } };
  it.each(["jpeg", "png", "webp", "avif"] as const)("is found in a %s", async (format) => {
    const photo = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#888" } })[format]().withExif(exif).toBuffer();
    const { place, camera, taken } = readTraces(new Uint8Array(photo));
    expect(place!.latitude).toBeCloseTo(-7.7714, 3);
    expect(place!.longitude).toBeCloseTo(110.3775, 3);
    expect(camera).toBe("samsung SM-S928B");
    expect(taken).toBe("2026:12:30 14:05:11");
  });
  it("is nothing in a plain photo, and no reason to stumble in a damaged one", async () => {
    const plain = new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#888" } }).jpeg().toBuffer());
    expect(readTraces(plain)).toEqual(NO_TRACES);
    const whole = new Uint8Array(await sharp({ create: { width: 64, height: 64, channels: 3, background: "#888" } }).jpeg().withExif(exif).toBuffer());
    for (let length = 0; length < 260; length += 7) expect(() => readTraces(whole.slice(0, length))).not.toThrow();
    const wild = whole.slice();
    for (let index = 30; index < 200; index += 1) wild[index] = (index * 197) & 255;
    expect(() => readTraces(wild)).not.toThrow();
  });
});

describe("a batch", () => {
  it("shrinks in halves and never enlarges", () => {
    expect(steps({ width: 6000, height: 4000 }, 800)).toEqual([{ width: 3000, height: 2000 }, { width: 1500, height: 1000 }, { width: 800, height: 533 }]);
    expect(steps({ width: 640, height: 480 }, 1920)).toEqual([{ width: 640, height: 480 }]);
    expect(fitWidth({ width: 5000, height: 1 }, 800)).toEqual({ width: 800, height: 1 });
  });
  it("gives every photo a name of its own", () => {
    expect(distinct(["IMG_1", "img_1", "IMG_1", "Kopi"], "webp")).toEqual(["IMG_1.webp", "img_1-2.webp", "IMG_1-3.webp", "Kopi.webp"]);
  });
});

describe("the edge of a cutout", () => {
  it("is blurred by means that stay right at the border", () => {
    const flat = new Float32Array(35).fill(0.4);
    expect([...blur(flat, 7, 5, 3)].every((value) => Math.abs(value - 0.4) < 1e-5)).toBe(true);
    expect([...stretch(Float32Array.of(0.2, 0.4, 0.6))].map((value) => Math.round(value * 10) / 10)).toEqual([0, 0.5, 1]);
  });
  it("loses the color of the old background", () => {
    // A dark blue subject before a white wall, with a soft edge between them.
    const size = 64;
    const amount = (x: number) => Math.min(1, Math.max(0, (x - 28) / 8));
    const mask = Float32Array.from({ length: size * size }, (_, index) => amount(index % size));
    const [red, green, blue] = [0.1, 0.1, 0.5].map((tone) => mask.map((value) => tone * value + 1 - value)) as [Float32Array, Float32Array, Float32Array];
    const gray = red.map((value, index) => 0.299 * value + 0.587 * green[index]! + 0.114 * blue[index]!);
    const pixels = new Uint8ClampedArray(size * size * 4);
    for (let index = 0; index < size * size; index += 1) pixels.set([red[index]! * 255, green[index]! * 255, blue[index]! * 255, 255], index * 4);
    cutOut(pixels, size, size, mask, guide(gray, mask, size, size), surroundings([red, green, blue], mask, size, size), size);
    const at = (x: number) => [...pixels.subarray((32 * size + x) * 4, (32 * size + x) * 4 + 4)];
    expect(at(10)[3]).toBe(0);
    expect(at(55)).toEqual([26, 26, 128, 255].map((value) => expect.closeTo(value, -0.5)));
    // Half way the photo is a light gray. The cutout has the dark blue of the subject there.
    expect(red[32 * size + 32]! * 255).toBeGreaterThan(130);
    expect(at(32)[0]).toBeLessThan(70);
    expect(at(32)[3]).toBeGreaterThan(60);
    expect(at(32)[3]).toBeLessThan(200);
  });
});

const model = new URL(`../public/photo/${release.version}/cutter.onnx`, import.meta.url);
const runtime = new URL(`../public/speech/${speech.version}/${speech.runtime.cpu.file}.wasm`, import.meta.url);
describe.skipIf(!existsSync(model) || !existsSync(runtime))("the real model", () => {
  it("cuts a cup of coffee out of a table", async () => {
    const wasm = readFileSync(runtime);
    ort.env.wasm.wasmBinary = wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.length);
    ort.env.wasm.numThreads = 1;
    const session = await ort.InferenceSession.create(new Uint8Array(readFileSync(model)), { extra: { session: { disable_quant_qdq: "1" } } });
    const raw = await sharp(new URL("../public/example/coffee.jpg", import.meta.url).pathname).resize(GRID, GRID, { fit: "fill" }).raw().toBuffer();
    const input = new Float32Array(GRID * GRID * 3);
    for (let index = 0; index < GRID * GRID; index += 1) for (let channel = 0; channel < 3; channel += 1) input[channel * GRID * GRID + index] = raw[index * 3 + channel]! / 255 - 0.5;
    const answer = await session.run({ [session.inputNames[0]!]: new ort.Tensor("float32", input, [1, 3, GRID, GRID]) });
    const mask = stretch(answer[session.outputNames[0]!]!.data as Float32Array);
    const at = (u: number, v: number) => mask[Math.floor(v * GRID) * GRID + Math.floor(u * GRID)]!;
    expect(at(0.45, 0.3)).toBeGreaterThan(0.95);
    expect(at(0.2, 0.6)).toBeGreaterThan(0.9);
    for (const [u, v] of [[0.03, 0.05], [0.96, 0.05], [0.96, 0.95], [0.02, 0.95]] as const) expect(at(u, v)).toBeLessThan(0.05);
  }, 180_000);
});
