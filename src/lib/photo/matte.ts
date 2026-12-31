/** What to do with the answer of the model, written on plain arrays so that a test can check it. */

/** The model answers with a picture of this many points on each side. */
export const GRID = 1024;

/** Stretches the answer to the whole range from 0 to 1, as the model was trained to be read. */
export function stretch(values: Float32Array): Float32Array {
  let [low, high] = [Infinity, -Infinity];
  for (const value of values) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  const span = high - low;
  return span < 1e-4 ? values.map(() => (high > 0.5 ? 1 : 0)) : values.map((value) => (value - low) / span);
}

/** The mean of every square of (2r + 1) points, in time that doesn't depend on r. */
export function blur(values: Float32Array, width: number, height: number, r: number): Float32Array {
  const rows = new Float32Array(values.length);
  const out = new Float32Array(values.length);
  for (let y = 0; y < height; y += 1) {
    const line = y * width;
    let sum = 0;
    for (let x = 0; x <= Math.min(r, width - 1); x += 1) sum += values[line + x]!;
    for (let x = 0; x < width; x += 1) {
      const [first, last] = [Math.max(0, x - r), Math.min(width - 1, x + r)];
      rows[line + x] = sum / (last - first + 1);
      if (x + r + 1 < width) sum += values[line + x + r + 1]!;
      if (x - r >= 0) sum -= values[line + x - r]!;
    }
  }
  const sums = new Float64Array(width);
  for (let y = 0; y <= Math.min(r, height - 1); y += 1) for (let x = 0; x < width; x += 1) sums[x]! += rows[y * width + x]!;
  for (let y = 0; y < height; y += 1) {
    const count = Math.min(height - 1, y + r) - Math.max(0, y - r) + 1;
    for (let x = 0; x < width; x += 1) {
      out[y * width + x] = sums[x]! / count;
      if (y + r + 1 < height) sums[x]! += rows[(y + r + 1) * width + x]!;
      if (y - r >= 0) sums[x]! -= rows[(y - r) * width + x]!;
    }
  }
  return out;
}

export interface Guide {
  a: Float32Array;
  b: Float32Array;
}
/**
 * A guided filter: near an edge, how much a point belongs to the subject becomes a straight line of how bright it is. Worked out on the
 * small grid and applied to the large photo, it follows hair and rims that the grid is too coarse for.
 */
export function guide(gray: Float32Array, mask: Float32Array, width: number, height: number, r = 5, eps = 4e-4): Guide {
  const size = mask.length;
  const [cross, square] = [new Float32Array(size), new Float32Array(size)];
  for (let index = 0; index < size; index += 1) {
    cross[index] = gray[index]! * mask[index]!;
    square[index] = gray[index]! ** 2;
  }
  const [meanGray, meanMask, meanCross, meanSquare] = [blur(gray, width, height, r), blur(mask, width, height, r), blur(cross, width, height, r), blur(square, width, height, r)];
  const [a, b] = [new Float32Array(size), new Float32Array(size)];
  for (let index = 0; index < size; index += 1) {
    a[index] = (meanCross[index]! - meanGray[index]! * meanMask[index]!) / (meanSquare[index]! - meanGray[index]! ** 2 + eps);
    b[index] = meanMask[index]! - a[index]! * meanGray[index]!;
  }
  return { a: blur(a, width, height, r), b: blur(b, width, height, r) };
}

/** The colors around each point, of the subject alone and of the background alone. */
export interface Surroundings {
  front: Float32Array[];
  back: Float32Array[];
}
export function surroundings(rgb: readonly Float32Array[], mask: Float32Array, width: number, height: number, r = 20): Surroundings {
  const rest = mask.map((value) => 1 - value);
  const side = (weights: Float32Array) => {
    // Twice, so that a point takes its color mostly from close by.
    const soft = blur(blur(weights, width, height, r), width, height, r);
    return rgb.map((channel) => {
      const sums = blur(blur(channel.map((value, index) => value * weights[index]!), width, height, r), width, height, r);
      return sums.map((value, index) => value / (soft[index]! + 1e-4));
    });
  };
  return { front: side(mask), back: side(rest) };
}

/** Reads between the points of a grid that covers the whole photo. */
export function between(values: Float32Array, u: number, v: number, size = GRID): number {
  const [x, y] = [Math.min(size - 1, Math.max(0, u * size - 0.5)), Math.min(size - 1, Math.max(0, v * size - 0.5))];
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const [right, bottom] = [Math.min(size - 1, left + 1), Math.min(size - 1, top + 1)];
  const [dx, dy] = [x - left, y - top];
  const [one, two] = [top * size, bottom * size];
  return (values[one + left]! * (1 - dx) + values[one + right]! * dx) * (1 - dy) + (values[two + left]! * (1 - dx) + values[two + right]! * dx) * dy;
}

const clamp = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

/**
 * Cuts the subject out of the photo. `pixels` is changed in place: its alpha becomes the mask, and along the edge the light of the old
 * background is taken out of the colors. Without that, a white wall leaves a white rim on a red background.
 */
export function cutOut(pixels: Uint8ClampedArray, width: number, height: number, mask: Float32Array, { a, b }: Guide, { front, back }: Surroundings, size = GRID): void {
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const at = (y * width + x) * 4;
      let alpha = between(mask, u, v, size);
      if (alpha <= 0.004) {
        pixels[at + 3] = 0;
        continue;
      }
      if (alpha < 0.996) {
        const gray = (0.299 * pixels[at]! + 0.587 * pixels[at + 1]! + 0.114 * pixels[at + 2]!) / 255;
        const fine = clamp(between(a, u, v, size) * gray + between(b, u, v, size));
        // The filter knows edges, and the model knows the subject. The less sure the model is, the more the filter decides.
        const doubt = Math.min(1, 4 * alpha * (1 - alpha) * 1.5);
        alpha = alpha * (1 - doubt) + fine * doubt;
        // Light gray veils and pinholes help nobody.
        alpha = clamp((alpha - 0.04) / 0.92);
        if (alpha > 0) {
          for (let channel = 0; channel < 3; channel += 1) {
            const [near, far] = [between(front[channel]!, u, v, size), between(back[channel]!, u, v, size)];
            const seen = pixels[at + channel]! / 255;
            pixels[at + channel] = 255 * clamp(near + alpha * (seen - alpha * near - (1 - alpha) * far));
          }
        }
      }
      pixels[at + 3] = Math.round((pixels[at + 3]! / 255) * alpha * 255);
    }
  }
}
