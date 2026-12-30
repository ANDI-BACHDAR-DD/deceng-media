import { memo } from "react";

/** Speech, as it looks on a timeline: words with short rests between them. The same for the same seed, on the server and here. */
export function speech(count: number, seed: number): number[] {
  return Array.from({ length: count }, (_, index) => {
    const x = index + seed * 97;
    const syllable = Math.abs(Math.sin(x * 0.9) * Math.cos(x * 0.37));
    const phrase = 0.5 + 0.5 * Math.sin(x * 0.11 + seed);
    return Math.round((0.08 + 0.92 * syllable * (phrase < 0.16 ? 0.08 : 0.35 + 0.65 * phrase)) * 1000) / 1000;
  });
}

/** Mirrored bars, drawn as one path so that a whole recording costs one element. */
export const Waveform = memo(function Waveform({ values, className, gap = 0.35 }: { values: readonly number[]; className?: string; gap?: number }) {
  const path = values.map((value, index) => {
    const half = Math.max(0.8, value * 48);
    return `M${index + 0.5} ${(50 - half).toFixed(1)}V${(50 + half).toFixed(1)}`;
  }).join("");
  return (
    <svg viewBox={`0 0 ${values.length} 100`} preserveAspectRatio="none" className={className} aria-hidden="true">
      <path d={path} stroke="currentColor" strokeWidth={1 - gap} fill="none" />
    </svg>
  );
});
