import type { FileKind } from "@/lib/files";
import { peaks } from "./peaks";

/** What the browser itself can tell about a file, without any engine. */
export interface Probe {
  kind: FileKind;
  /** Seconds. Zero for photos, and for files this browser can't play. */
  duration: number;
  width: number;
  height: number;
  /** One picture with `frames` small ones side by side. */
  strip: { url: string; frames: number } | null;
  peaks: number[] | null;
  playable: boolean;
  /** Nothing more will be found. */
  done: boolean;
}

const FRAMES = 12;
const PEAKS = 240;
/** Decoded sound needs far more memory than the file. Beyond these limits the timeline goes without a waveform. */
const MOST_SECONDS = 40 * 60;
const MOST_BYTES = 300 * 1024 * 1024;

function once(target: HTMLMediaElement, event: string, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error("timeout")), ms);
    const done = (error?: Error) => {
      clearTimeout(timer);
      target.removeEventListener(event, good);
      target.removeEventListener("error", bad);
      if (error) reject(error);
      else resolve();
    };
    const good = () => done();
    const bad = () => done(new Error("unreadable"));
    target.addEventListener(event, good);
    target.addEventListener("error", bad);
  });
}

async function seek(video: HTMLVideoElement, time: number): Promise<void> {
  const settled = once(video, "seeked", 4000);
  video.currentTime = time;
  await settled;
}

async function filmstrip(video: HTMLVideoElement, duration: number): Promise<Probe["strip"]> {
  const height = 96;
  const width = Math.max(24, Math.min(220, Math.round((video.videoWidth / video.videoHeight) * height)));
  const canvas = document.createElement("canvas");
  canvas.width = width * FRAMES;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  for (let index = 0; index < FRAMES; index += 1) {
    await seek(video, Math.min(duration - 0.05, ((index + 0.5) / FRAMES) * duration));
    context.drawImage(video, index * width, 0, width, height);
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72));
  canvas.width = 0;
  return blob ? { url: URL.createObjectURL(blob), frames: FRAMES } : null;
}

export async function waveform(file: Blob, duration: number): Promise<number[] | null> {
  if (duration > MOST_SECONDS || file.size > MOST_BYTES) return null;
  try {
    // A context at 8 kHz makes the browser hand over a sixth of the samples. A drawing needs no more.
    const sound = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await file.arrayBuffer());
    return peaks(Array.from({ length: sound.numberOfChannels }, (_, index) => sound.getChannelData(index)), PEAKS);
  } catch {
    return null;
  }
}

async function image(file: File): Promise<Probe> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  const canvas = document.createElement("canvas");
  canvas.height = 168;
  canvas.width = Math.max(40, Math.min(400, Math.round((width / height) * 168)));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.8));
  return { kind: "image", duration: 0, width, height, strip: blob ? { url: URL.createObjectURL(blob), frames: 1 } : null, peaks: null, playable: true, done: true };
}

/** Opens a file in a hidden player for as long as `look` needs it. */
async function opened<T>(file: File, look: (video: HTMLVideoElement) => Promise<T>): Promise<T> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.playsInline = true;
  try {
    const loaded = once(video, "loadeddata", 15_000);
    video.src = url;
    await loaded;
    return await look(video);
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** The length and the shape of a file, which the tools need before anything else. Photos are done after this. */
export function measure(file: File, kind: FileKind): Promise<Probe> {
  if (kind === "image") return image(file);
  return opened(file, async (video) => {
    if (!Number.isFinite(video.duration)) {
      // Recordings made in a browser don't say how long they are until somebody goes to their end.
      const known = once(video, "durationchange", 4000);
      video.currentTime = 1e7;
      await known.catch(() => undefined);
    }
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const pictures = video.videoWidth > 0 && video.videoHeight > 0;
    return { kind: pictures ? "video" : "audio", duration, width: video.videoWidth, height: video.videoHeight, strip: null, peaks: null, playable: true, done: false };
  });
}

/** What the timeline draws. The sound first: it takes a moment, while going to twelve places in a large video takes seconds. */
export async function draw(file: File, found: Probe, onFound: (more: Pick<Probe, "peaks" | "strip" | "done">) => void): Promise<void> {
  const peaks = await waveform(file, found.duration);
  onFound({ peaks, strip: null, done: false });
  const strip = found.kind === "video" && found.duration > 0 ? await opened(file, (video) => filmstrip(video, found.duration)).catch(() => null) : null;
  onFound({ peaks, strip, done: true });
}
