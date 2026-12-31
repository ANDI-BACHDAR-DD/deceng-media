export interface Size {
  width: number;
  height: number;
}
/** A window onto a photo, in its pixels. It may reach over the edge, where only the new background is. */
export interface Frame extends Size {
  x: number;
  y: number;
}
export type Shape = "original" | "2x3" | "3x4" | "4x6" | "1x1";

/** Sizes in centimeters are the ones Indonesian offices ask for. */
export const SHAPES: Record<Shape, { label: string; ratio: number | null; cm: [number, number] | null }> = {
  original: { label: "As it is", ratio: null, cm: null },
  "2x3": { label: "2 × 3", ratio: 2 / 3, cm: [2, 3] },
  "3x4": { label: "3 × 4", ratio: 3 / 4, cm: [3, 4] },
  "4x6": { label: "4 × 6", ratio: 4 / 6, cm: [4, 6] },
  "1x1": { label: "Square", ratio: 1, cm: null },
};

const inch = 2.54;
/** Print shops ask for 300 dots an inch. Twice as many leave room to print it larger. */
export const DPI = 600;
export const dots = (cm: number, dpi = DPI) => Math.round((cm / inch) * dpi);

/** How large the finished picture is. A pas foto has the size of its paper, others keep the pixels they have. */
export function outputSize(shape: Shape, frame: Size): Size {
  const { cm } = SHAPES[shape];
  if (cm) return { width: dots(cm[0]), height: dots(cm[1]) };
  const shrink = Math.min(1, 4096 / Math.max(frame.width, frame.height));
  return { width: Math.max(1, Math.round(frame.width * shrink)), height: Math.max(1, Math.round(frame.height * shrink)) };
}

/** Holds a frame where it makes sense: some of the subject stays in view, and the place where a body was cut off by the photo stays out. */
export function hold(frame: Frame, photo: Size, ratio: number): Frame {
  const height = Math.min(photo.height * 1.6, Math.max(photo.height * 0.08, frame.height));
  const width = height * ratio;
  const x = Math.min(photo.width - width * 0.25, Math.max(-width * 0.75, frame.x));
  const lowest = Math.max(photo.height - height, -height * 0.6);
  const y = Math.min(lowest, Math.max(-height * 0.6, frame.y));
  return { x, y, width, height };
}

/** The largest frame of a shape in the middle of a photo. */
export function centered(photo: Size, ratio: number): Frame {
  const height = Math.min(photo.height, photo.width / ratio);
  const width = height * ratio;
  return { x: (photo.width - width) / 2, y: (photo.height - height) / 2, width, height };
}

/** The same middle, larger or smaller. */
export function zoomed(frame: Frame, factor: number, photo: Size, ratio: number): Frame {
  const height = frame.height / factor;
  return hold({ x: frame.x + (frame.width - height * ratio) / 2, y: frame.y + (frame.height - height) / 2, width: height * ratio, height }, photo, ratio);
}

/**
 * Finds a head in a mask, without a model for faces: from the top, a person gets wider until the ears, narrower to the neck, and much
 * wider at the shoulders. Gives the frame of a pas foto, or null when the outline is not one of a person.
 */
export function portrait(mask: Uint8Array | Uint8ClampedArray, columns: number, rows: number, photo: Size, ratio: number): Frame | null {
  const spans = Array.from({ length: rows }, (_, y) => {
    let [first, last] = [-1, -1];
    for (let x = 0; x < columns; x += 1) {
      if (mask[y * columns + x]! < 128) continue;
      if (first < 0) first = x;
      last = x;
    }
    return { first, last, wide: first < 0 ? 0 : last - first + 1 };
  });
  const top = spans.findIndex(({ wide }, y) => wide >= 2 && (spans[y + 1]?.wide ?? 0) >= 2);
  if (top < 0) return null;
  const most = Math.max(...spans.map(({ wide }) => wide));
  let [head, ears] = [0, top];
  for (let y = top; y < rows; y += 1) {
    const { wide } = spans[y]!;
    if (wide > head) [head, ears] = [wide, y];
    // The head ends where the outline is clearly narrower than it was, or where it leaps to the shoulders.
    if (wide < head * 0.84) break;
    if (y - top > head * 0.7 && wide > head * 1.02 && wide > (spans[Math.max(top, y - Math.ceil(rows * 0.03))]?.wide ?? 0) * 1.25) break;
  }
  let neck = ears;
  for (let y = ears; y < Math.min(rows, ears + head * 1.4); y += 1) if (spans[y]!.wide > 0 && spans[y]!.wide <= spans[neck]!.wide) neck = y;
  const tall = neck - top;
  const { first, last } = spans[ears]!;
  if (most < head * 1.25 || tall < head * 0.55 || tall > head * 2.2 || head < columns * 0.02) return null;
  const [across, down] = [photo.width / columns, photo.height / rows];
  // From the hair to the neck takes a little under half of the picture, with some air above.
  const height = (tall * down) / 0.46;
  const width = height * ratio;
  const middle = ((first + last + 1) / 2) * across;
  return hold({ x: middle - width / 2, y: top * down - height * 0.09, width, height }, photo, ratio);
}

export interface Sheet extends Size {
  places: { x: number; y: number }[];
  each: Size;
}
/** Fills a sheet of 4R paper, 10.2 × 15.2 cm, the way that holds the most copies. */
export function sheet(cm: [number, number], dpi = 300): Sheet {
  const [gap, edge] = [dots(0.2, dpi), dots(0.25, dpi)];
  const each = { width: dots(cm[0], dpi), height: dots(cm[1], dpi) };
  const [short, long] = [dots(10.2, dpi), dots(15.2, dpi)];
  const [upright, lying] = ([[short, long], [long, short]] as const).map(([width, height]) => ({
    width, height,
    columns: Math.floor((width - 2 * edge + gap) / (each.width + gap)),
    rows: Math.floor((height - 2 * edge + gap) / (each.height + gap)),
  }));
  const best = lying!.columns * lying!.rows > upright!.columns * upright!.rows ? lying! : upright!;
  const left = Math.round((best.width - best.columns * (each.width + gap) + gap) / 2);
  const above = Math.round((best.height - best.rows * (each.height + gap) + gap) / 2);
  const places = Array.from({ length: best.columns * best.rows }, (_, index) => ({ x: left + (index % best.columns) * (each.width + gap), y: above + Math.floor(index / best.columns) * (each.height + gap) }));
  return { width: best.width, height: best.height, places, each };
}

/** Fits a photo into a largest width. A small one stays as it is: more pixels would only make it heavier. */
export function fitWidth(photo: Size, most: number | null): Size {
  const shrink = most === null ? 1 : Math.min(1, most / photo.width);
  return { width: Math.max(1, Math.round(photo.width * shrink)), height: Math.max(1, Math.round(photo.height * shrink)) };
}
