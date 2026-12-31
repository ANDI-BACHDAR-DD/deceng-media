import { describe, expect, it } from "vitest";
import { formatsFor, recordingName, Stopwatch } from "@/lib/recorder/formats";

describe("formats", () => {
  it("are those of the browser, and MP4 only with sound that phones can play", () => {
    const chrome = (type: string) => type.includes("avc1") || type.includes("webm");
    expect(formatsFor("screen", chrome).map(({ container }) => container)).toEqual(["mp4", "webm"]);
    const linux = (type: string) => type.includes("webm") || type === "video/mp4;codecs=avc1,opus";
    expect(formatsFor("screen", linux).map(({ container }) => container)).toEqual(["webm"]);
  });
  it("offer MP3 for a voice, made from whatever the browser writes", () => {
    const safari = (type: string) => type.includes("mp4");
    expect(formatsFor("voice", safari)).toEqual([{ container: "mp3", mime: "audio/mp4;codecs=mp4a.40.2" }, { container: "mp4", mime: "audio/mp4;codecs=mp4a.40.2" }]);
    expect(formatsFor("voice", () => false)).toEqual([]);
  });
});

it("names a recording after its moment, for every system", () => {
  expect(recordingName(new Date(2026, 11, 31, 7, 5), "screen")).toBe("Recording 2026-12-31 07.05");
});

it("doesn't count the time of a pause", () => {
  let now = 0;
  const watch = new Stopwatch(() => now);
  watch.start();
  now = 4000;
  watch.pause();
  now = 60_000;
  expect(watch.seconds).toBe(4);
  watch.start();
  watch.start();
  now = 61_500;
  expect(watch.seconds).toBe(5.5);
});
