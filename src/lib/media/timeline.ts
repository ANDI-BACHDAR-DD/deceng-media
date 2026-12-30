export interface Span {
  id: string;
  /** Seconds. Photos have no length of their own and get a few seconds. */
  duration: number;
}
export interface Placed extends Span {
  /** Shares of the width of the timeline. */
  left: number;
  width: number;
}

/**
 * Lays clips side by side by their length, and still leaves every one wide enough to grab: a photo next to an hour of lecture
 * would otherwise be a hair. Clips that would be too narrow get `least`, and the others share the rest by length.
 */
export function layout(clips: readonly Span[], least = 0.08): Placed[] {
  if (clips.length === 0) return [];
  const floor = Math.min(least, 1 / clips.length);
  const small = new Set<string>();
  let scale = 0;
  for (let changed = true; changed; ) {
    changed = false;
    const rest = clips.filter((clip) => !small.has(clip.id));
    const time = rest.reduce((sum, clip) => sum + Math.max(0, clip.duration), 0);
    scale = time > 0 ? (1 - small.size * floor) / time : 0;
    for (const clip of rest) {
      if (clip.duration * scale >= floor - 1e-9) continue;
      small.add(clip.id);
      changed = true;
    }
  }
  let left = 0;
  return clips.map((clip) => {
    const width = small.size === clips.length ? 1 / clips.length : small.has(clip.id) ? floor : clip.duration * scale;
    const placed = { ...clip, left, width };
    left += width;
    return placed;
  });
}

/** Which clip lies at a share of the width, and how far into it that is. */
export function at(placed: readonly Placed[], share: number): { clip: Placed; time: number } | null {
  const x = Math.min(1, Math.max(0, share));
  const clip = placed.find((one) => x < one.left + one.width) ?? placed.at(-1);
  if (!clip) return null;
  return { clip, time: Math.min(clip.duration, Math.max(0, ((x - clip.left) / clip.width) * clip.duration)) };
}

/** The way back: where a moment of a clip lies. */
export function shareOf(clip: Placed, time: number): number {
  return clip.left + (clip.duration > 0 ? Math.min(1, Math.max(0, time / clip.duration)) : 0) * clip.width;
}
