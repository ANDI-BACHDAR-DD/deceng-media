import type { MediaInfo } from "./info";
import type { Plan } from "./plan";

/** Every command the app gives to ffmpeg is written here, as plain lists of words that a test can read. */

const seconds = (value: number) => (Math.round(value * 1000) / 1000).toString();
/** Phones store the place in a video. A file that is about to be sent doesn't need it. */
const PRIVATE = ["-map_metadata", "-1", "-map_chapters", "-1"];
const WEB = ["-movflags", "+faststart"];
/** Bright HDR video from newer phones, brought to the range that every screen and every encoder here knows. */
const TONE = "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p";

export type Effort = "quick" | "sharp";
const PRESET: Record<Effort, string> = { quick: "superfast", sharp: "veryfast" };

export function compressCommand(input: string, output: string, plan: Plan, info: MediaInfo, effort: Effort): string[] {
  const { videoKbps: rate } = plan;
  const filters = [...(info.video && info.video.fps > plan.fps + 0.5 ? [`fps=${seconds(plan.fps)}`] : []), `scale=${plan.width}:${plan.height}:flags=bicubic`, ...(info.video?.hdr ? [TONE] : []), "setsar=1"];
  return [
    "-i", input, "-map", "0:v:0", ...(plan.audioKbps > 0 ? ["-map", "0:a:0"] : []),
    "-vf", filters.join(","),
    "-c:v", "libx264", "-preset", PRESET[effort], "-profile:v", "high", "-pix_fmt", "yuv420p",
    "-b:v", `${rate}k`, "-maxrate", `${Math.round(rate * 1.6)}k`, "-bufsize", `${Math.round(rate * 3)}k`,
    ...(plan.audioKbps > 0 ? ["-c:a", "aac", "-b:a", `${plan.audioKbps}k`, "-ac", String(plan.channels), "-ar", "48000"] : []),
    ...PRIVATE, ...WEB, "-y", output,
  ];
}

export interface Cut {
  input: string;
  start: number;
  end: number;
  info: MediaInfo;
}
export type CutFormat = "mp4" | "mp3" | "gif";

export const GIF_SECONDS = 20;
const GIF_WIDTH = 480;

/** Cuts, joins and changes the speed in one go. Clips of different shapes are fitted into the frame of the first one. */
export function cutCommand(cuts: readonly Cut[], speed: number, format: CutFormat, output: string): string[] {
  const inputs = cuts.flatMap(({ input, start, end }) => ["-ss", seconds(start), "-t", seconds(end - start), "-i", input]);
  const withPicture = format !== "mp3";
  const lead = cuts.find((cut) => cut.info.video)?.info.video;
  const short = lead ? Math.min(1, 1080 / Math.min(lead.width, lead.height)) : 1;
  const [width, height] = lead ? [Math.round((lead.width * short) / 2) * 2, Math.round((lead.height * short) / 2) * 2] : [1280, 720];
  const fps = Math.min(30, Math.max(...cuts.map((cut) => cut.info.video?.fps ?? 0)) || 30);
  const chains: string[] = [];
  const joined: string[] = [];
  cuts.forEach((cut, index) => {
    const length = (cut.end - cut.start) / speed;
    if (withPicture) {
      chains.push(
        cut.info.video
          ? `[${index}:v:0]fps=${seconds(fps)},scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=bicubic,${cut.info.video.hdr ? `${TONE},` : ""}pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,setpts=(PTS-STARTPTS)/${speed}[v${index}]`
          : `color=c=black:s=${width}x${height}:r=${seconds(fps)}:d=${seconds(length)},setsar=1,format=yuv420p[v${index}]`,
      );
      joined.push(`[v${index}]`);
    }
    if (format !== "gif") {
      chains.push(
        cut.info.audio
          ? `[${index}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS${speed === 1 ? "" : `,atempo=${speed}`}[a${index}]`
          : `anullsrc=r=48000:cl=stereo,atrim=duration=${seconds(length)},aformat=sample_fmts=fltp[a${index}]`,
      );
      joined.push(`[a${index}]`);
    }
  });
  const [v, a] = [withPicture ? 1 : 0, format === "gif" ? 0 : 1];
  chains.push(`${joined.join("")}concat=n=${cuts.length}:v=${v}:a=${a}${v ? "[v]" : ""}${a ? "[a]" : ""}`);
  if (format === "gif") {
    chains.push(`[v]fps=12,scale=${Math.min(GIF_WIDTH, width)}:-2:flags=lanczos,split[p][q]`, "[p]palettegen=stats_mode=diff[c]", "[q][c]paletteuse=dither=bayer:bayer_scale=4[g]");
    return [...inputs, "-filter_complex", chains.join(";"), "-map", "[g]", "-loop", "0", "-y", output];
  }
  const sound = format === "mp3" ? ["-c:a", "libmp3lame", "-b:a", "192k"] : ["-c:a", "aac", "-b:a", "160k"];
  // The same quality everywhere, but never more data than the clips had: a cut should not outgrow what it was cut from.
  const most = Math.max(0, ...cuts.map((cut) => cut.info.video?.kbps ?? 0));
  const known = cuts.every((cut) => !cut.info.video || cut.info.video.kbps > 0);
  const cap = known && most > 0 ? ["-maxrate", `${Math.max(500, most)}k`, "-bufsize", `${Math.max(500, most) * 2}k`] : [];
  const picture = withPicture ? ["-map", "[v]", "-c:v", "libx264", "-preset", "superfast", "-crf", "22", ...cap, "-profile:v", "high"] : [];
  return [...inputs, "-filter_complex", chains.join(";"), ...picture, "-map", "[a]", ...sound, ...PRIVATE, ...(withPicture ? WEB : []), "-y", output];
}

/** Takes the packets as they are. It takes a second for any length, and begins at the nearest full picture before the start. */
export function instantCutCommand({ input, start, end }: Cut, output: string): string[] {
  return ["-ss", seconds(start), "-i", input, "-t", seconds(end - start), "-map", "0:v:0?", "-map", "0:a:0?", "-c", "copy", "-avoid_negative_ts", "make_zero", ...PRIVATE, ...(output.endsWith(".mp4") ? WEB : []), "-y", output];
}

/** MP4 can hold these without a new encoding, and every phone plays them. */
export function canCutInstantly(info: MediaInfo): boolean {
  return info.video !== null && ["h264", "hevc"].includes(info.video.codec) && (info.audio === null || ["aac", "mp3"].includes(info.audio.codec));
}

export type Clarity = "off" | "gentle" | "strong";

/**
 * The chain behind voice clarity. First everything below 85 Hz goes, where fans and traffic rumble and no voice speaks. Then the steady
 * noise, which the filter learns while it listens. Last, loud and quiet voices come to the level that podcasts use.
 */
export function clarityFilter(clarity: Clarity): string | null {
  if (clarity === "off") return null;
  // Twice, because one pass still lets the hum of the mains through.
  return ["highpass=f=85", "highpass=f=85", clarity === "gentle" ? "afftdn=nr=12:nf=-40:tn=1" : "afftdn=nr=24:nf=-32:tn=1", "loudnorm=I=-16:TP=-1.5:LRA=11"].join(",");
}

export type AudioFormat = "mp3" | "wav";

export function audioCommand(input: string, output: string, format: AudioFormat, clarity: Clarity, part?: { start: number; length: number }): string[] {
  const filter = clarityFilter(clarity);
  return [
    ...(part ? ["-ss", seconds(part.start), "-t", seconds(part.length)] : []),
    "-i", input, "-vn", "-map", "0:a:0", ...(filter ? ["-af", filter] : []), "-ar", "48000",
    ...(format === "mp3" ? ["-c:a", "libmp3lame", "-b:a", "192k"] : ["-c:a", "pcm_s16le"]), ...PRIVATE, "-y", output,
  ];
}

/** The sound as a speech model takes it: 16,000 samples a second, one channel, in files of a minute each. */
export const decodeCommand = (input: string, pattern: string) => ["-i", input, "-vn", "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-f", "segment", "-segment_time", "60", "-segment_format", "s16le", "-y", pattern];

/** Puts a recording into order without encoding it again: browsers write files that don't say how long they are, and players can't jump in them. */
export const finishCommand = (input: string, output: string) => ["-fflags", "+genpts", "-i", input, "-map", "0", "-c", "copy", ...PRIVATE, ...(/\.(mp4|m4a)$/.test(output) ? WEB : []), "-y", output];

export const probeCommand = (input: string, output: string) => ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", "-o", output, input];
