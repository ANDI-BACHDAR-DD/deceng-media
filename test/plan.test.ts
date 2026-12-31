import { describe, expect, it } from "vitest";
import { audioCommand, canCutInstantly, clarityFilter, cutCommand } from "@/lib/ffmpeg/commands";
import { parseInfo, type MediaInfo } from "@/lib/ffmpeg/info";
import { fitShortSide, label, MB, planCompression, tighten, type Source } from "@/lib/ffmpeg/plan";
import { parseTime } from "@/lib/media/time";
import { baseName, safeName } from "@/lib/save";

const phone: Source = { bytes: 184 * MB, duration: 90, width: 1920, height: 1080, fps: 30, hasAudio: true };
const planOf = (source: Source, limit: number) => {
  const verdict = planCompression(source, limit);
  if (verdict.kind !== "ready") throw new Error(verdict.kind);
  return verdict.plan;
};

describe("the plan for a size limit", () => {
  it.each([16, 25, 10, 12, 5])("stays under %d MB, and uses nearly all of it", (megabytes) => {
    const { estimate } = planOf(phone, megabytes * MB);
    expect(estimate).toBeLessThan(megabytes * MB);
    expect(estimate).toBeGreaterThan(megabytes * MB * 0.93);
  });
  it("follows the formula: what the sound leaves goes to the picture", () => {
    const plan = planOf(phone, 16 * MB);
    expect(plan.audioKbps).toBe(96);
    expect(plan.videoKbps).toBe(Math.floor((16 * MB * 8 * 0.95) / 90 / 1000 - 7 - 96));
  });
  it("makes the picture smaller before it makes it ugly", () => {
    const heights = [25, 16, 10, 5, 3].map((megabytes) => label(planOf(phone, megabytes * MB)));
    const lines = heights.map((text) => Number.parseInt(text, 10));
    expect([...lines].sort((a, b) => b - a)).toEqual(lines);
    expect(lines[0]).toBeGreaterThan(lines.at(-1)!);
  });
  it("keeps a phone video upright", () => {
    const plan = planOf({ ...phone, width: 1080, height: 1920 }, 10 * MB);
    expect(plan.height).toBeGreaterThan(plan.width);
    expect([plan.width % 2, plan.height % 2]).toEqual([0, 0]);
    expect(fitShortSide(1080, 1920, 720)).toEqual({ width: 720, height: 1280 });
  });
  it("gives up 60 frames a second only when there are no bits for them", () => {
    expect(planOf({ ...phone, fps: 60, duration: 20 }, 25 * MB).fps).toBe(60);
    expect(planOf({ ...phone, fps: 60 }, 10 * MB).fps).toBe(30);
  });
  it("spends nothing on sound that isn't there", () => {
    expect(planOf({ ...phone, hasAudio: false }, 16 * MB)).toMatchObject({ audioKbps: 0 });
  });
  it("says so when a file is small enough already", () => {
    expect(planCompression({ ...phone, bytes: 9 * MB }, 10 * MB)).toEqual({ kind: "small-enough" });
  });
  it("says so when a video is too long, with the size and the length that would do", () => {
    const lecture = { ...phone, bytes: 900 * MB, duration: 3600 };
    const verdict = planCompression(lecture, 16 * MB);
    if (verdict.kind !== "too-long") throw new Error(verdict.kind);
    expect(planCompression(lecture, verdict.smallest).kind).toBe("ready");
    expect(planCompression({ ...lecture, duration: verdict.longest }, 16 * MB).kind).toBe("ready");
    expect(planCompression({ ...lecture, duration: verdict.longest + 5 }, 16 * MB).kind).toBe("too-long");
  });
  it("lowers the rate by what was too much", () => {
    const plan = planOf(phone, 16 * MB);
    expect(tighten(plan, 17.6 * MB, 16 * MB).videoKbps).toBeLessThan(plan.videoKbps * 0.9);
  });
});

describe("what ffprobe says", () => {
  const video = { codec_type: "video", codec_name: "hevc", width: 1920, height: 1080, avg_frame_rate: "30000/1001", r_frame_rate: "30/1" };
  it("is read with the turn of the phone and the kind of light", () => {
    const info = parseInfo(JSON.stringify({ streams: [{ ...video, bit_rate: "9000000", color_transfer: "arib-std-b67", side_data_list: [{ side_data_type: "Display Matrix", rotation: -90 }] }, { codec_type: "audio", codec_name: "aac", channels: 1 }], format: { duration: "12.5" } }));
    expect(info).toEqual({ duration: 12.5, video: { codec: "hevc", width: 1080, height: 1920, fps: 29.97, hdr: true, kbps: 9000 }, audio: { codec: "aac", channels: 1 } });
  });
  it("doesn't take the cover of a song for a video", () => {
    expect(parseInfo(JSON.stringify({ streams: [{ codec_type: "audio", codec_name: "mp3", channels: 2 }, { ...video, codec_name: "mjpeg", disposition: { attached_pic: 1 } }], format: { duration: "200" } })).video).toBeNull();
  });
  it("copes with recordings that don't know their rate or length", () => {
    expect(parseInfo(JSON.stringify({ streams: [{ ...video, avg_frame_rate: "0/0", r_frame_rate: "1000/1", duration: "7" }], format: {} }))).toMatchObject({ duration: 7, video: { fps: 30 } });
  });
});

describe("commands", () => {
  const info: MediaInfo = { duration: 60, video: { codec: "h264", width: 1920, height: 1080, fps: 30, hdr: false, kbps: 4000 }, audio: { codec: "aac", channels: 2 } };
  it("never give a cut more data than the clips had", () => {
    const cut = { input: "a", start: 0, end: 5, info };
    expect(cutCommand([cut], 1, "mp4", "o.mp4").join(" ")).toContain("-maxrate 4000k");
    expect(cutCommand([cut, { ...cut, info: { ...info, video: { ...info.video!, kbps: 0 } } }], 1, "mp4", "o.mp4")).not.toContain("-maxrate");
  });
  it("cut instantly only what an MP4 can hold as it is", () => {
    expect(canCutInstantly(info)).toBe(true);
    expect(canCutInstantly({ ...info, video: { ...info.video!, codec: "vp9" } })).toBe(false);
    expect(canCutInstantly({ ...info, audio: { codec: "opus", channels: 2 } })).toBe(false);
  });
  it("hold the chain for clear voices", () => {
    expect(clarityFilter("off")).toBeNull();
    expect(clarityFilter("gentle")).toMatch(/^(highpass=f=85,){2}afftdn=.*,loudnorm=/);
    expect(audioCommand("a", "b.mp3", "mp3", "off")).toEqual(expect.arrayContaining(["libmp3lame", "192k"]));
  });
  it("leave out the picture of an MP3, and the sound of a GIF", () => {
    const cut = { input: "a", start: 0, end: 5, info };
    expect(cutCommand([cut], 1, "mp3", "o.mp3").join(" ")).not.toContain(":v:0]");
    expect(cutCommand([cut], 1, "gif", "o.gif").join(" ")).not.toContain(":a:0]");
  });
});

describe("times somebody types", () => {
  it.each([["1:30", 90], ["01:02:03.5", 3723.5], ["42", 42], ["0:07.25", 7.25], ["1,5", 1.5]])("%s", (text, seconds) => expect(parseTime(text)).toBeCloseTo(seconds));
  it.each(["", "abc", "1:75", "1:2:3:4", "-3"])("refuses “%s”", (text) => expect(parseTime(text)).toBeNull());
});

describe("file names", () => {
  it("work on every system", () => {
    expect(safeName('Kuliah: "minggu 3"/bagian?', "x")).toBe("Kuliah minggu 3 bagian");
    expect(safeName("  ..  ", "video")).toBe("video");
    expect(safeName("CON", "video")).toBe("video");
    expect(baseName("rapat.2026.mp4")).toBe("rapat.2026");
  });
});
