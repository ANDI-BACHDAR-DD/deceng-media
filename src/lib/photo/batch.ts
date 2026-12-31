import { fitWidth, type Size } from "./frame";

export type BatchFormat = "webp" | "avif" | "jpg" | "png";
export interface BatchOptions {
  format: BatchFormat;
  /** From 1 to 100. PNG has none. */
  quality: number;
  /** The largest width, or null to leave the size alone. */
  most: number | null;
}
export const MOST_PHOTOS = 50;

/** Photo editors shrink in steps. Going from 6000 to 800 points at once would skip most of them and leave jagged edges. */
export function steps(from: Size, most: number | null): Size[] {
  const goal = fitWidth(from, most);
  const out: Size[] = [];
  let now = from;
  while (now.width > goal.width * 2) {
    now = { width: Math.ceil(now.width / 2), height: Math.ceil(now.height / 2) };
    out.push(now);
  }
  return [...out, goal];
}

/** Two photos called "IMG_1.jpg" and "IMG_1.png" would become one file in a ZIP. */
export function distinct(names: readonly string[], ending: string): string[] {
  const taken = new Set<string>();
  return names.map((name) => {
    let [free, count] = [name, 2];
    while (taken.has(free.toLowerCase())) free = `${name}-${count++}`;
    taken.add(free.toLowerCase());
    return `${free}.${ending}`;
  });
}
