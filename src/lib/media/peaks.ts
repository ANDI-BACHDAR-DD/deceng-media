/** The loudest sample in each of `count` equal parts, scaled so that the loudest of all is 1. Silence stays 0. */
export function peaks(channels: readonly Float32Array[], count: number): number[] {
  const length = channels[0]?.length ?? 0;
  if (length === 0 || count < 1) return [];
  const found = Array.from({ length: count }, (_, index) => {
    const [from, to] = [Math.floor((index * length) / count), Math.max(Math.floor((index * length) / count) + 1, Math.floor(((index + 1) * length) / count))];
    let top = 0;
    for (const samples of channels) for (let i = from; i < to && i < length; i += 1) top = Math.max(top, Math.abs(samples[i] ?? 0));
    return top;
  });
  const top = Math.max(...found);
  // Below this level a recording holds nothing but the hiss of the microphone.
  return top < 0.002 ? found.map(() => 0) : found.map((value) => value / top);
}
