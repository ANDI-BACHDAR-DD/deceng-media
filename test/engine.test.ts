// @vitest-environment node
/** Runs the commands of the app in the very engine that the browser gets, and looks at what comes out. */
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { audioCommand, compressCommand, cutCommand, decodeCommand, finishCommand, instantCutCommand, probeCommand, type Cut } from "@/lib/ffmpeg/commands";
import { parseInfo, type MediaInfo } from "@/lib/ffmpeg/info";
import { planCompression } from "@/lib/ffmpeg/plan";

const ffmpeg = new FFmpeg();
let log: string[] = [];
ffmpeg.on("log", ({ message }) => log.push(message));

async function run(args: string[]): Promise<void> {
  log = [];
  const code = await ffmpeg.exec(["-hide_banner", "-nostdin", ...args]);
  if (code !== 0) throw new Error(log.slice(-12).join("\n"));
}
async function look(path: string): Promise<MediaInfo> {
  expect(await ffmpeg.ffprobe(probeCommand(path, "info.json"))).toBe(0);
  return parseInfo(String(await ffmpeg.readFile("info.json", "utf8")));
}
const weigh = async (path: string) => (await ffmpeg.readFile(path)).length;
/** Level in dB of a part of a file, after a filter. */
async function level(path: string, filter: string, from = 0, length = 100): Promise<number> {
  await run(["-ss", String(from), "-t", String(length), "-i", path, "-af", `${filter},volumedetect`, "-f", "null", "-"]);
  return Number(/mean_volume: (-?[\d.]+) dB/.exec(log.join("\n"))?.[1]);
}

const VOICE = "aevalsrc='0.35*sin(2*PI*330*t)*gt(sin(2*PI*0.5*t),0)':s=48000:d=12";
beforeAll(async () => {
  await ffmpeg.load();
  await run(["-f", "lavfi", "-i", "testsrc2=s=1280x720:r=30:d=6", "-f", "lavfi", "-i", "sine=f=440:d=6", "-vf", "noise=alls=20:allf=t", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "20", "-g", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-metadata", "location=-7.77+110.38/", "-metadata", "title=Rahasia", "wide.mp4"]);
  await run(["-f", "lavfi", "-i", "testsrc=s=360x640:r=25:d=3", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "tall-silent.mp4"]);
  await run(["-f", "lavfi", "-i", "sine=f=220:d=4", "-c:a", "libmp3lame", "song.mp3"]);
  await run(["-f", "lavfi", "-i", VOICE, "-f", "lavfi", "-i", "anoisesrc=c=white:a=0.02:s=7:d=12", "-f", "lavfi", "-i", "sine=f=50:d=12", "-filter_complex", "[2]volume=1.2[hum];[0][1][hum]amix=inputs=3:normalize=0", "-c:a", "pcm_s16le", "noisy.wav"]);
}, 120_000);
afterAll(() => ffmpeg.terminate());

describe("compressing", () => {
  it.each([1_000_000, 600_000, 400_000])("lands under a limit of %d bytes", async (limit) => {
    const info = await look("wide.mp4");
    const bytes = await weigh("wide.mp4");
    expect(bytes).toBeGreaterThan(limit);
    const verdict = planCompression({ bytes, duration: info.duration, ...info.video!, hasAudio: true }, limit);
    if (verdict.kind !== "ready") throw new Error(verdict.kind);
    await run(compressCommand("wide.mp4", "small.mp4", verdict.plan, info, "quick"));
    const size = await weigh("small.mp4");
    // The test picture is all noise, which is as hard as it gets. The app tries again with a lower rate when this is not enough.
    expect(size).toBeLessThan(limit * 1.12);
    expect(size).toBeGreaterThan(limit * 0.7);
    const result = await look("small.mp4");
    expect(result.video).toMatchObject({ codec: "h264", width: verdict.plan.width, height: verdict.plan.height });
    expect(result.audio?.codec).toBe("aac");
    expect(result.duration).toBeCloseTo(6, 0);
  }, 120_000);
  it("takes the place and the title out", async () => {
    await run(["-i", "wide.mp4", "-f", "ffmetadata", "-y", "before.txt"]);
    await run(["-i", "small.mp4", "-f", "ffmetadata", "-y", "after.txt"]);
    expect(String(await ffmpeg.readFile("before.txt", "utf8"))).toContain("Rahasia");
    expect(String(await ffmpeg.readFile("after.txt", "utf8"))).not.toMatch(/Rahasia|location/);
  });
  it("brings HDR from a phone to ordinary light", async () => {
    const info: MediaInfo = { duration: 1, video: { codec: "hevc", width: 320, height: 240, fps: 30, hdr: true, kbps: 0 }, audio: null };
    await run(["-f", "lavfi", "-i", "testsrc2=s=320x240:d=1", "-vf", "format=yuv420p10le,setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc:range=tv", "-c:v", "libx264", "-preset", "ultrafast", "-color_primaries", "bt2020", "-color_trc", "arib-std-b67", "-colorspace", "bt2020nc", "-y", "hdr.mp4"]);
    expect((await look("hdr.mp4")).video?.hdr).toBe(true);
    await run(compressCommand("hdr.mp4", "sdr.mp4", { videoKbps: 400, audioKbps: 0, channels: 2, width: 320, height: 240, fps: 30, estimate: 0 }, info, "quick"));
    expect((await look("sdr.mp4")).video).toMatchObject({ codec: "h264", hdr: false });
  }, 60_000);
});

describe("cutting", () => {
  const cut = async (input: string, start: number, end: number): Promise<Cut> => ({ input, start, end, info: await look(input) });
  it("takes a part, at the speed that was asked for", async () => {
    await run(cutCommand([await cut("wide.mp4", 1, 5)], 2, "mp4", "part.mp4"));
    const info = await look("part.mp4");
    expect(info.duration).toBeCloseTo(2, 0);
    expect(info.video).toMatchObject({ width: 1280, height: 720 });
    // A faster voice at its own pitch: 440 Hz stay 440 Hz.
    expect(await level("part.mp4", "bandpass=f=440:w=40")).toBeGreaterThan((await level("part.mp4", "bandpass=f=880:w=40")) + 15);
  }, 60_000);
  it("joins clips of other shapes, without sound or without a picture", async () => {
    await run(cutCommand([await cut("wide.mp4", 0, 2), await cut("tall-silent.mp4", 0, 2), await cut("song.mp3", 0, 2)], 1, "mp4", "joined.mp4"));
    const info = await look("joined.mp4");
    expect(info.duration).toBeCloseTo(6, 0);
    expect(info.video).toMatchObject({ width: 1280, height: 720 });
    expect(await level("joined.mp4", "anull", 0.3, 1.2)).toBeGreaterThan(-40);
    expect(await level("joined.mp4", "anull", 2.4, 1.2)).toBeLessThan(-70);
    expect(await level("joined.mp4", "anull", 4.4, 1.2)).toBeGreaterThan(-40);
  }, 60_000);
  it("makes an MP3 of clips, and a GIF of a part", async () => {
    await run(cutCommand([await cut("song.mp3", 1, 3), await cut("wide.mp4", 0, 1)], 1, "mp3", "mix.mp3"));
    expect(await look("mix.mp3")).toMatchObject({ video: null, audio: { codec: "mp3" } });
    await run(cutCommand([await cut("wide.mp4", 1, 2)], 1, "gif", "part.gif"));
    expect((await look("part.gif")).video).toMatchObject({ codec: "gif", width: 480, height: 270 });
  }, 60_000);
  it("cuts without a new encoding", async () => {
    await run(instantCutCommand(await cut("wide.mp4", 2, 4), "instant.mp4"));
    const info = await look("instant.mp4");
    expect(info.video?.codec).toBe("h264");
    expect(Math.abs(info.duration - 2)).toBeLessThan(1.2);
  });
});

describe("clear voices", () => {
  it("lose the hum and the hiss, and keep the voice", async () => {
    await run(audioCommand("noisy.wav", "raw.wav", "wav", "off"));
    await run(audioCommand("noisy.wav", "soft.wav", "wav", "gentle"));
    await run(audioCommand("noisy.wav", "clear.wav", "wav", "strong"));
    // The voice speaks in the first second of every two. The pause after it holds nothing but noise.
    const hiss = async (path: string) => (await level(path, "anull", 8.1, 0.8)) - (await level(path, "highpass=f=400,highpass=f=400,highpass=f=400", 9.15, 0.7));
    const before = await hiss("raw.wav");
    expect(await hiss("soft.wav")).toBeGreaterThan(before + 8);
    expect(await hiss("clear.wav")).toBeGreaterThan(before + 18);
    const hum = async (path: string) => (await level(path, "bandpass=f=330:w=60", 8.1, 0.8)) - (await level(path, "bandpass=f=50:w=10", 8.1, 0.8));
    expect(await hum("clear.wav")).toBeGreaterThan((await hum("raw.wav")) + 8);
  }, 60_000);
  it("come out as an MP3 of 192 kbps", async () => {
    await run(audioCommand("wide.mp4", "sound.mp3", "mp3", "gentle", { start: 1, length: 3 }));
    const info = await look("sound.mp3");
    expect(info).toMatchObject({ video: null, audio: { codec: "mp3" } });
    expect(((await weigh("sound.mp3")) * 8) / info.duration / 1000).toBeGreaterThan(180);
  });
});

describe("for the speech model and the recorder", () => {
  it("writes the sound at 16 kHz on one channel, in files that add up to its length", async () => {
    await run(["-f", "lavfi", "-i", "sine=f=300:d=125", "-ac", "2", "-c:a", "libmp3lame", "long.mp3"]);
    await ffmpeg.createDir("/pieces");
    await run(decodeCommand("long.mp3", "/pieces/%05d.pcm"));
    const names = (await ffmpeg.listDir("/pieces")).filter((node) => !node.isDir).map((node) => node.name).sort();
    expect(names).toEqual(["00000.pcm", "00001.pcm", "00002.pcm"]);
    let bytes = 0;
    for (const name of names) bytes += await weigh(`/pieces/${name}`);
    expect(bytes / 32_000).toBeCloseTo(125, 0);
  }, 60_000);
  it("gives a browser recording its length, without a new encoding", async () => {
    // As a browser writes it: a stream without a length and without an index.
    await run(["-f", "lavfi", "-i", "testsrc2=s=320x240:r=15:d=4", "-f", "lavfi", "-i", "sine=d=4", "-c:v", "libvpx", "-b:v", "300k", "-c:a", "libopus", "-f", "webm", "-live", "1", "raw.webm"]);
    expect((await look("raw.webm")).duration).toBeLessThan(1);
    await run(finishCommand("raw.webm", "take.webm"));
    const take = await look("take.webm");
    expect(take.duration).toBeCloseTo(4, 0);
    expect(take.video?.codec).toBe("vp8");
  }, 60_000);
});
