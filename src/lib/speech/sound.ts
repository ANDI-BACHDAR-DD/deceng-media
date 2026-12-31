/** Whisper hears 16,000 samples a second, on one channel. */
export const RATE = 16_000;
/** Loudness is measured in steps of a tenth of a second. */
export const STEP = 0.1;
const STEP_SAMPLES = RATE * STEP;

/** How loud each tenth of a second is, from 0 to 1. */
export function levelsOf(samples: Int16Array): Float32Array {
  const levels = new Float32Array(Math.ceil(samples.length / STEP_SAMPLES));
  for (let step = 0; step < levels.length; step += 1) {
    const [from, to] = [step * STEP_SAMPLES, Math.min(samples.length, (step + 1) * STEP_SAMPLES)];
    let sum = 0;
    for (let index = from; index < to; index += 1) sum += (samples[index]! / 32768) ** 2;
    levels[step] = Math.sqrt(sum / Math.max(1, to - from));
  }
  return levels;
}

/**
 * Above this, somebody may be speaking. It follows the recording: a phone at the back of a lecture hall is quiet all the way through,
 * and a fixed limit would skip the whole lecture.
 */
export function thresholdOf(levels: Float32Array): number {
  if (levels.length === 0) return 1;
  const sorted = levels.slice().sort();
  const loud = sorted[Math.floor((sorted.length - 1) * 0.95)]!;
  return Math.max(0.0006, loud * 0.06);
}

/** Seconds of sound between two moments. */
export function soundBetween(levels: Float32Array, threshold: number, from: number, to: number): number {
  let steps = 0;
  for (let step = Math.max(0, Math.floor(from / STEP + 1e-6)); step < Math.min(levels.length, Math.ceil(to / STEP - 1e-6)); step += 1) if (levels[step]! >= threshold) steps += 1;
  return steps * STEP;
}

/** The first moment with sound at or after `from`, or null when the rest is silent. A single click doesn't count. */
export function nextSound(levels: Float32Array, threshold: number, from: number): number | null {
  for (let step = Math.max(0, Math.floor(from / STEP + 1e-6)); step < levels.length; step += 1) {
    if (levels[step]! >= threshold && (step + 1 >= levels.length || levels[step + 1]! >= threshold)) return Math.max(from, step * STEP);
  }
  return null;
}

/** Where a stretch of speech ends: at the first rest of two seconds, or after `most` seconds. */
export function endOfSpeech(levels: Float32Array, threshold: number, from: number, most: number, rest = 2): number {
  const last = Math.min(levels.length * STEP, from + most);
  let quiet = 0;
  for (let step = Math.floor(from / STEP + 1e-6); step * STEP < last; step += 1) {
    quiet = (levels[step] ?? 0) >= threshold ? 0 : quiet + 1;
    const begun = (step + 1 - quiet) * STEP;
    // The first half second may be the air before the first word.
    if (quiet * STEP >= rest - 1e-6 && begun > from + 0.5) return Math.min(last, begun + 0.4);
  }
  return last;
}

/** Turns stored samples into the numbers a model takes. */
export function toFloat(samples: Int16Array): Float32Array<ArrayBuffer> {
  const out = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) out[index] = samples[index]! / 32768;
  return out;
}
