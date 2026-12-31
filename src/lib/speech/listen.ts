import type { Segment } from "@/lib/database.types";
import { endOfSpeech, nextSound, soundBetween, thresholdOf } from "./sound";

/** Whisper always listens to half a minute at a time. */
export const WINDOW = 30;
export type Language = "id" | "en";

export interface Heard {
  /** Moments count from the beginning of the window. */
  segments: Segment[];
  heard: number;
}
export interface Ear {
  hear: (sound: Float32Array<ArrayBuffer>, language: Language) => Promise<Heard>;
  /** How much more the sound seems to be Indonesian than English. Below zero it is English. */
  lean: (sound: Float32Array<ArrayBuffer>) => Promise<number>;
}
export interface Recording {
  duration: number;
  levels: Float32Array;
  read: (from: number, seconds: number) => Promise<Float32Array<ArrayBuffer>>;
}

const round = (value: number) => Math.round(value * 100) / 100;

/** Asks at up to three places, because recordings often begin with small talk or a greeting in the other language. */
export async function detect(recording: Recording, ear: Ear): Promise<Language> {
  const threshold = thresholdOf(recording.levels);
  const places = new Set<number>();
  for (const share of recording.duration > 90 ? [0, 0.35, 0.7] : [0]) {
    const at = nextSound(recording.levels, threshold, share * recording.duration);
    if (at !== null) places.add(at);
  }
  let sum = 0;
  for (const at of places) sum += await ear.lean(await recording.read(at, Math.min(WINDOW, recording.duration - at)));
  return sum > 0 ? "id" : "en";
}

/**
 * Goes through a recording of any length, window by window. The next window begins where the last sure sentence ended, so no word is cut
 * in half. Silence is skipped: with nothing to hear, the model makes things up.
 */
export async function listen(recording: Recording, ear: Ear, language: Language, onHeard: (segments: Segment[], at: number) => void, signal?: AbortSignal): Promise<void> {
  const { duration, levels, read } = recording;
  const threshold = thresholdOf(levels);
  let at = 0;
  let before = "";
  let times = 0;
  while (at < duration - 0.2) {
    signal?.throwIfAborted();
    const sound = nextSound(levels, threshold, at);
    if (sound === null) break;
    // A little air before the first word helps to catch it.
    const from = Math.max(at, sound - 0.2);
    // A long rest inside of a window confuses the model, so the window ends where the rest begins.
    const length = Math.min(endOfSpeech(levels, threshold, from, WINDOW), duration) - from;
    if (length < 0.3) break;
    const result = await ear.hear(await read(from, length), language);
    signal?.throwIfAborted();
    const fresh: Segment[] = [];
    for (const { start, end, text } of result.segments) {
      const clean = text.trim();
      const [begin, finish] = [round(from + start), round(Math.min(duration, from + Math.max(end, start + 0.2)))];
      // Words over a silent stretch were not said by anybody.
      if (!clean || soundBetween(levels, threshold, begin - 0.3, finish + 0.3) < 0.15) continue;
      times = clean.toLowerCase() === before ? times + 1 : 0;
      before = clean.toLowerCase();
      if (times < 2) fresh.push({ start: begin, end: finish, text: clean });
    }
    let heard = result.heard;
    const last = result.segments.at(-1)?.end ?? 0;
    // The model may stop early and leave the rest of the window unheard. If somebody goes on speaking there, that part comes next.
    if (heard >= length && last > 2 && soundBetween(levels, threshold, from + last + 0.5, from + length) > 1.5) heard = last;
    at = from + Math.max(Math.min(1, length), heard);
    onHeard(fresh, Math.min(at, duration));
  }
  onHeard([], duration);
}
