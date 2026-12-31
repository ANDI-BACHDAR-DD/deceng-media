import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Segment } from "@/lib/database.types";
import { detect, listen, type Ear, type Recording } from "@/lib/speech/listen";
import release from "@/lib/speech/release.json";
import { endOfSpeech, levelsOf, nextSound, RATE, soundBetween, thresholdOf, toFloat } from "@/lib/speech/sound";
import { cues, paragraphs, readTokens, toSrt, toTxt, toVtt, unloop } from "@/lib/speech/text";
import { loadWhisper } from "@/lib/speech/whisper";

const FIRST = 50364;
const at = (seconds: number) => FIRST + Math.round(seconds / 0.02);

describe("what Whisper writes", () => {
  it("is cut at its moments, and an unfinished end is heard again", () => {
    expect(readTokens([at(0), 1, 2, at(4.2), at(4.2), 3, at(9), at(9), 4, 5], FIRST, 30)).toEqual({ parts: [{ start: 0, end: 4.2, tokens: [1, 2] }, { start: 4.2, end: 9, tokens: [3] }], heard: 9 });
  });
  it("goes on where the last pair of moments stands", () => {
    expect(readTokens([at(0), 1, at(5), at(5)], FIRST, 30).heard).toBe(5);
  });
  it("counts the window as heard when the speech ends by itself", () => {
    expect(readTokens([at(0), 1, at(11)], FIRST, 30)).toMatchObject({ parts: [{ end: 11 }], heard: 30 });
    expect(readTokens([], FIRST, 30)).toEqual({ parts: [], heard: 30 });
  });
  it("never stands still when a window has no end mark at all", () => {
    expect(readTokens([at(0), 1, 2, 3], FIRST, 30)).toEqual({ parts: [{ start: 0, end: 30, tokens: [1, 2, 3] }], heard: 30 });
  });
  it("loses its loops, and keeps words that people do repeat", () => {
    expect(unloop("kita mulai terima kasih terima kasih terima kasih terima kasih terima kasih")).toEqual({ text: "kita mulai terima kasih", looped: true });
    expect(unloop("ya ya ya, betul sekali")).toEqual({ text: "ya ya ya, betul sekali", looped: false });
  });
});

describe("silence", () => {
  const tone = (seconds: number, loud: number) => Int16Array.from({ length: seconds * RATE }, (_, index) => Math.sin(index * 0.3) * loud * 32767);
  const join = (...parts: Int16Array[]) => Int16Array.from(parts.flatMap((part) => [...part]));
  it("is told from speech by the loudness of the recording itself", () => {
    for (const loud of [0.5, 0.02]) {
      const levels = levelsOf(join(tone(3, loud * 0.005), tone(2, loud), tone(4, loud * 0.005), tone(2, loud)));
      const limit = thresholdOf(levels);
      expect(nextSound(levels, limit, 0)).toBeCloseTo(3, 1);
      expect(nextSound(levels, limit, 5.1)).toBeCloseTo(9, 1);
      expect(soundBetween(levels, limit, 0, 11)).toBeCloseTo(4, 0);
      expect(endOfSpeech(levels, limit, 2.8, 30)).toBeCloseTo(5.4, 1);
      expect(endOfSpeech(levels, limit, 9, 30)).toBeCloseTo(11, 1);
    }
  });
});

describe("a long recording", () => {
  const duration = 95;
  // Speech all the way, except between 40 and 60 seconds.
  const levels = Float32Array.from({ length: duration * 10 }, (_, step) => (step >= 400 && step < 600 ? 0 : 0.2));
  const asked: [number, number][] = [];
  const recording: Recording = { duration, levels, read: async (from, seconds) => { asked.push([from, seconds]); return new Float32Array(Math.round(seconds * RATE)); } };
  it("is heard window by window, without the silence", async () => {
    const ear: Ear = { lean: async () => 1, hear: async (sound) => { const length = sound.length / RATE; return { segments: [{ start: 0, end: Math.min(24, length), text: ` words ${asked.length}` }], heard: length > 24 ? 24 : length }; } };
    const words: Segment[] = [];
    const places: number[] = [];
    await listen(recording, ear, "id", (segments, place) => { words.push(...segments); places.push(place); });
    expect(asked.map(([from]) => Math.round(from))).toEqual([0, 24, 60, 84]);
    expect(asked[1]![1]).toBeLessThan(17);
    expect(words.every((word, index) => index === 0 || word.start >= words[index - 1]!.start)).toBe(true);
    expect(words.at(-1)!.end).toBeLessThanOrEqual(duration);
    expect(places.at(-1)).toBe(duration);
  });
  it("drops words that the model puts over silence, and a sentence that comes again and again", async () => {
    let turn = 0;
    const ear: Ear = { lean: async () => 1, hear: async () => ({ segments: [{ start: 0, end: 5, text: "Terima kasih." }, ...(turn++ === 0 ? [{ start: 42, end: 44, text: "Sampai jumpa." }] : [])], heard: 5 }) };
    const words: string[] = [];
    await listen(recording, ear, "id", (segments) => words.push(...segments.map(({ text }) => text)));
    expect(words.filter((text) => text === "Terima kasih.").length).toBeLessThanOrEqual(3);
    expect(words).not.toContain("Sampai jumpa.");
  });
  it("asks for the language at more than one place", async () => {
    const leans = [-1, 3, 2];
    expect(await detect(recording, { hear: async () => ({ segments: [], heard: 1 }), lean: async () => leans.shift()! })).toBe("id");
    expect(leans).toEqual([]);
  });
  it("stops when it is told to", async () => {
    const stop = new AbortController();
    const ear: Ear = { lean: async () => 1, hear: async () => { stop.abort(); return { segments: [], heard: 5 }; } };
    await expect(listen(recording, ear, "id", () => undefined, stop.signal)).rejects.toThrow();
  });
});

describe("files", () => {
  const words: Segment[] = [
    { start: 0, end: 2.5, text: "Selamat pagi." },
    { start: 2.5, end: 12.5, text: "Kalau kecepatannya dua kali lipat, energinya naik menjadi empat kali lipat, dan jarak pengereman pun menjadi jauh lebih panjang." },
    { start: 3725.04, end: 3727, text: "a < b & c" },
  ];
  it("have paragraphs with their moments", () => {
    expect(paragraphs(words)).toHaveLength(2);
    expect(toTxt(words)).toMatch(/^\[0:00\] Selamat pagi\. Kalau .*panjang\.\n\n\[1:02:05\] a < b & c\n$/);
  });
  it("have subtitles of two short lines, that follow each other", () => {
    const made = cues(words);
    expect(made.length).toBeGreaterThan(3);
    for (const [index, cue] of made.entries()) {
      expect(cue.text.split("\n").length).toBeLessThanOrEqual(2);
      expect(cue.text.split("\n").every((line) => line.length <= 42)).toBe(true);
      expect(cue.end).toBeGreaterThan(cue.start);
      if (index > 0) expect(cue.start).toBeGreaterThanOrEqual(made[index - 1]!.end - 1e-6);
    }
  });
  it("follow the rules of SRT and VTT", () => {
    expect(toSrt(words)).toMatch(/^1\n00:00:00,000 --> 00:00:02,500\nSelamat pagi\.\n\n2\n/);
    expect(toSrt(words)).toContain("01:02:05,040 --> 01:02:07,000\na < b & c\n");
    expect(toVtt(words)).toMatch(/^WEBVTT\n\n00:00:00\.000 --> 00:00:02\.500\n/);
    expect(toVtt(words)).toContain("a &lt; b &amp; c");
  });
});

const folder = new URL(`../public/speech/${release.version}/`, import.meta.url).pathname;
describe.skipIf(!existsSync(`${folder}tiny/config.json`))("the real model", () => {
  it("hears which language it is, and what is said", async () => {
    const raw = readFileSync(new URL("../public/example/check.pcm", import.meta.url));
    const samples = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    const recording: Recording = { duration: samples.length / RATE, levels: levelsOf(samples), read: async (from, seconds) => toFloat(samples.slice(Math.round(from * RATE), Math.round((from + seconds) * RATE))) };
    const ear = await loadWhisper({ folder, name: "tiny", device: "cpu" });
    expect(await detect(recording, ear)).toBe("en");
    const words: Segment[] = [];
    await listen(recording, ear, "en", (segments) => words.push(...segments));
    expect(words.map(({ text }) => text).join(" ").toLowerCase()).toContain("country can do for you");
    expect(words[0]!.start).toBeLessThan(1);
  }, 60_000);
});
