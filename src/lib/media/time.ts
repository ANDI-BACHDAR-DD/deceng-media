/** 00:14:22.40, and without the hours where they are zero. */
export function timecode(seconds: number, hours = false): string {
  const hundredths = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 100));
  const two = (value: number) => String(value).padStart(2, "0");
  const h = Math.floor(hundredths / 360_000);
  const body = `${two(Math.floor(hundredths / 6000) % 60)}:${two(Math.floor(hundredths / 100) % 60)}.${two(hundredths % 100)}`;
  return h > 0 || hours ? `${two(h)}:${body}` : body;
}

/** For lists and rulers: 0:42, 14:22, 1:02:05. */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const [h, m, s] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];

/** The distance between two marks of a ruler, so that no more than `most` fit into the time. */
export function rulerStep(seconds: number, most: number): number {
  return STEPS.find((step) => seconds / step <= Math.max(1, most)) ?? 7200;
}

/** Reads 90, 1:30, 01:30.5 or 1:02:03. Null for anything else. */
export function parseTime(text: string): number | null {
  const parts = text.trim().replace(",", ".").split(":");
  if (parts.length > 3 || !parts.every((part, index) => (index === parts.length - 1 ? /^\d+(\.\d+)?$/ : /^\d+$/).test(part))) return null;
  const numbers = parts.map(Number);
  if (numbers.slice(1).some((value) => value >= 60)) return null;
  return numbers.reduce((sum, value) => sum * 60 + value, 0);
}
