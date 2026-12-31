export interface Source {
  bytes: number;
  /** Seconds. */
  duration: number;
  /** As the viewer sees it, turned phones included. */
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
}

export interface Plan {
  videoKbps: number;
  /** Zero for a video without sound. */
  audioKbps: number;
  channels: 1 | 2;
  width: number;
  height: number;
  fps: number;
  /** What the file should weigh, in bytes. */
  estimate: number;
}

export type Verdict = { kind: "ready"; plan: Plan } | { kind: "small-enough" } | { kind: "too-long"; smallest: number; longest: number };

/** Upload limits are counted in millions of bytes by some and in 1,048,576 by others. The smaller one passes both. */
export const MB = 1_000_000;
/** Below this, faces turn into blocks at any size. */
export const LEAST_VIDEO_KBPS = 150;
/** Kept free for the frame table of an MP4, and for an encoder that lands a little high. */
const SPARE = 0.95;
const TABLE_KBPS = 7;
const LADDER = [2160, 1440, 1080, 720, 540, 480, 360] as const;
/** Bits for each pixel of each frame that a fast H.264 encoder needs for a clean picture. */
const CLEAN = 0.08;

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

/** The size with this many lines on its short side. A phone video stays upright: 1080 × 1920 becomes 720 × 1280. */
export function fitShortSide(width: number, height: number, short: number): { width: number; height: number } {
  const scale = Math.min(1, short / Math.min(width, height));
  return { width: even(width * scale), height: even(height * scale) };
}

/** Works out how to get a video under a limit: B(video) = max(150, limit × 8 / seconds − B(audio)), then the size that this rate can fill. */
export function planCompression(source: Source, limit: number): Verdict {
  if (source.bytes <= limit) return { kind: "small-enough" };
  const total = (limit * 8 * SPARE) / source.duration / 1000 - TABLE_KBPS;
  const [audioKbps, channels] = !source.hasAudio ? ([0, 2] as const) : total > 1400 ? ([128, 2] as const) : total > 700 ? ([96, 2] as const) : total > 350 ? ([64, 2] as const) : ([48, 1] as const);
  if (total - audioKbps < LEAST_VIDEO_KBPS) {
    const least = LEAST_VIDEO_KBPS + (source.hasAudio ? 48 : 0) + TABLE_KBPS;
    return { kind: "too-long", smallest: Math.ceil((least * 1000 * source.duration) / 8 / SPARE), longest: Math.floor((limit * 8 * SPARE) / 1000 / least) };
  }
  const videoKbps = Math.floor(total - audioKbps);
  const rate = (size: { width: number; height: number }, fps: number) => (videoKbps * 1000) / (size.width * size.height * fps);
  const full = { width: even(source.width), height: even(source.height) };
  // Smooth motion is worth keeping only where there are bits for it.
  const fps = source.fps > 31 && rate(fitShortSide(source.width, source.height, 720), source.fps) < 0.1 ? 30 : Math.min(60, source.fps);
  const sizes = [full, ...LADDER.filter((short) => short < Math.min(source.width, source.height)).map((short) => fitShortSide(source.width, source.height, short))];
  const size = sizes.find((candidate) => rate(candidate, fps) >= CLEAN) ?? sizes.at(-1)!;
  return { kind: "ready", plan: { videoKbps, audioKbps, channels, ...size, fps, estimate: Math.round(((videoKbps + audioKbps + TABLE_KBPS) * 1000 * source.duration) / 8) } };
}

/** For the rare video that still came out too large: the same plan with a rate that makes up for it. */
export function tighten(plan: Plan, size: number, limit: number): Plan {
  const spent = plan.audioKbps + TABLE_KBPS;
  const share = (limit / size) * 0.97;
  return { ...plan, videoKbps: Math.max(60, Math.floor((plan.videoKbps + spent) * share - spent)) };
}

/** 720p, and how much of the picture that is. */
export const label = (size: { width: number; height: number }) => `${Math.min(size.width, size.height)}p`;
