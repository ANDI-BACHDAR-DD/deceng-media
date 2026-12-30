import { describe, expect, it } from "vitest";
import { extensionOf, kindOf } from "@/lib/files";
import { formatBytes, plural, savedPercent } from "@/lib/format";
import { peaks } from "@/lib/media/peaks";
import { clock, rulerStep, timecode } from "@/lib/media/time";
import { at, layout, shareOf } from "@/lib/media/timeline";
import { matchScore, TOOLS, toolsFor } from "@/lib/tools";

const bytes = (...parts: (string | number[])[]) => Uint8Array.from(parts.flatMap((part) => (typeof part === "string" ? [...part].map((c) => c.charCodeAt(0)) : part)));
const box = (brand: string) => bytes([0, 0, 0, 32], "ftyp", brand);

describe("telling files apart by their first bytes", () => {
  it.each([
    ["MP4", box("isom"), "video"],
    ["MOV", box("qt  "), "video"],
    ["an old MOV", bytes([0, 0, 0, 8], "wide"), "video"],
    ["MKV and WebM", bytes([0x1a, 0x45, 0xdf, 0xa3, 1]), "video"],
    ["AVI", bytes("RIFF", [0, 0, 0, 0], "AVI "), "video"],
    ["M4A", box("M4A "), "audio"],
    ["WAV", bytes("RIFF", [0, 0, 0, 0], "WAVE"), "audio"],
    ["MP3 with tags", bytes("ID3", [4]), "audio"],
    ["MP3 without tags", bytes([0xff, 0xfb, 0x90, 0x64]), "audio"],
    ["AAC", bytes([0xff, 0xf1, 0x50, 0x80]), "audio"],
    ["Ogg", bytes("OggS"), "audio"],
    ["FLAC", bytes("fLaC"), "audio"],
    ["JPG", bytes([0xff, 0xd8, 0xff, 0xe0]), "image"],
    ["PNG", bytes([0x89], "PNG"), "image"],
    ["WebP", bytes("RIFF", [0, 0, 0, 0], "WEBP"), "image"],
    ["AVIF", box("avif"), "image"],
    ["HEIC, which most browsers can't open", box("heic"), null],
    ["PDF", bytes("%PDF-1.7"), null],
    ["plain bytes of 255", bytes([0xff, 0xff, 0xff, 0xff]), null],
    ["a file too short to tell", bytes([1]), null],
  ] as const)("knows %s", (_, head, kind) => expect(kindOf(head)).toBe(kind));
  it("reads extensions", () => expect([extensionOf("a.b.mp4"), extensionOf(".env"), extensionOf("rekaman")]).toEqual(["MP4", "FILE", "FILE"]));
});

describe("time", () => {
  it.each([[0, "00:00.00"], [862.4, "14:22.40"], [3600 + 862.4, "01:14:22.40"], [59.999, "01:00.00"], [-3, "00:00.00"], [Number.NaN, "00:00.00"]])("%d seconds are %s", (seconds, text) => expect(timecode(seconds)).toBe(text));
  it("can show the hours all the time", () => expect(timecode(862.4, true)).toBe("00:14:22.40"));
  it.each([[0, "0:00"], [42.4, "0:42"], [862, "14:22"], [3725, "1:02:05"], [59.7, "1:00"]])("%d seconds read %s in a list", (seconds, text) => expect(clock(seconds)).toBe(text));
  it("spaces the marks of a ruler", () => {
    expect([rulerStep(10, 5), rulerStep(24, 6), rulerStep(5400, 9), rulerStep(1, 10), rulerStep(200_000, 5)]).toEqual([2, 5, 600, 0.5, 7200]);
  });
});

describe("the timeline", () => {
  const sum = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) * 1e9) / 1e9;
  it("shares its width by length", () => {
    const placed = layout([{ id: "a", duration: 30 }, { id: "b", duration: 10 }]);
    expect(placed.map(({ left, width }) => [left, width])).toEqual([[0, 0.75], [0.75, 0.25]]);
  });
  it("keeps a photo next to an hour of lecture wide enough to grab", () => {
    const placed = layout([{ id: "photo", duration: 4 }, { id: "lecture", duration: 3600 }, { id: "short", duration: 60 }], 0.1);
    expect(placed.map((clip) => clip.width)).toEqual([0.1, 0.8, 0.1]);
    expect(placed[2]?.left).toBeCloseTo(0.9);
  });
  it("copes with nothing, with clips of no length, and with many", () => {
    expect(layout([])).toEqual([]);
    expect(layout([{ id: "a", duration: 0 }, { id: "b", duration: 0 }]).map((clip) => clip.width)).toEqual([0.5, 0.5]);
    const many = layout(Array.from({ length: 40 }, (_, index) => ({ id: String(index), duration: index === 0 ? 3600 : 5 })), 0.1);
    expect(sum(many.map((clip) => clip.width))).toBe(1);
    expect(Math.min(...many.map((clip) => clip.width))).toBeGreaterThan(0.024);
  });
  it("finds the moment under a pointer, and the way back", () => {
    const placed = layout([{ id: "a", duration: 30 }, { id: "b", duration: 10 }]);
    expect(at(placed, 0.5)).toMatchObject({ clip: { id: "a" }, time: 20 });
    expect(at(placed, 0.875)).toMatchObject({ clip: { id: "b" }, time: 5 });
    expect(at(placed, 7)).toMatchObject({ clip: { id: "b" }, time: 10 });
    expect(at(placed, -1)).toMatchObject({ clip: { id: "a" }, time: 0 });
    expect(at([], 0.5)).toBeNull();
    for (const share of [0.1, 0.4, 0.8]) {
      const found = at(placed, share)!;
      expect(shareOf(found.clip, found.time)).toBeCloseTo(share);
    }
  });
});

describe("waveforms", () => {
  it("take the loudest of every part and of every channel", () => {
    expect(peaks([Float32Array.of(0, 0.1, -0.5, 0.2), Float32Array.of(0.25, 0, 0, 0)], 2)).toEqual([0.5, 1]);
  });
  it("stay flat for silence, and work for sounds shorter than the drawing", () => {
    expect(peaks([new Float32Array(100)], 4)).toEqual([0, 0, 0, 0]);
    expect(peaks([Float32Array.of(0.5)], 3)).toHaveLength(3);
    expect(peaks([], 3)).toEqual([]);
  });
});

describe("sizes", () => {
  it.each([[0, "0 B"], [1024, "1 KB"], [14.8 * 1024 * 1024, "14.80 MB"], [184 * 1024 * 1024, "184.0 MB"], [2.5 * 1024 ** 3, "2.50 GB"]])("%d bytes read %s", (value, text) => expect(formatBytes(value)).toBe(text));
  it("count what was saved, never less than nothing", () => expect([savedPercent(184, 14.8), savedPercent(100, 130)]).toEqual([92, 0]));
  it("agree in number", () => expect([plural(1, "file"), plural(2, "file")]).toEqual(["1 file", "2 files"]));
});

describe("tool catalog", () => {
  const find = (query: string) => TOOLS.map((tool) => ({ slug: tool.slug, score: matchScore(tool.name, query, tool.keywords) })).filter((hit) => hit.score > 0).sort((a, b) => b.score - a.score).map((hit) => hit.slug);
  it("has seven tools with addresses of their own", () => expect(new Set(TOOLS.map((tool) => tool.slug)).size).toBe(7));
  it("is found by what people type, in English or Indonesian", () => {
    expect(find("kompres")).toEqual(["compress-video"]);
    expect(find("transkrip")).toEqual(["transcribe"]);
    expect(find("rekam layar")).toEqual(["recorder"]);
    expect(find("3x4")).toEqual(["background-remover"]);
    expect(find("mp3")).toEqual(["audio-studio"]);
    expect(find("zzz")).toEqual([]);
  });
  it("offers what fits the files", () => {
    expect(toolsFor(["video"]).map((tool) => tool.slug)).toEqual(["compress-video", "trim-merge", "transcribe", "audio-studio"]);
    expect(toolsFor(["image"]).map((tool) => tool.slug)).toEqual(["background-remover", "image-batch"]);
    expect(toolsFor([])).toEqual([]);
  });
});
