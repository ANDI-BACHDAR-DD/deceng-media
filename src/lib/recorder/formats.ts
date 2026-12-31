export type Mode = "screen" | "voice";
export type Container = "mp4" | "webm" | "mp3";
export type Quality = "1080" | "720";

/** What the recorder of the browser may write, best first. MP4 counts only with AAC sound: phones and WhatsApp don't play others. */
const TYPES: Record<Mode, { container: Exclude<Container, "mp3">; types: readonly string[] }[]> = {
  screen: [
    { container: "mp4", types: ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2"] },
    { container: "webm", types: ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"] },
  ],
  voice: [
    { container: "webm", types: ["audio/webm;codecs=opus", "audio/webm"] },
    { container: "mp4", types: ["audio/mp4;codecs=mp4a.40.2", "audio/mp4"] },
  ],
};

export interface Format {
  container: Container;
  /** What the recorder writes. For MP3 the engine makes the file afterwards. */
  mime: string;
}

export function formatsFor(mode: Mode, supported: (type: string) => boolean): Format[] {
  const own = TYPES[mode].flatMap(({ container, types }) => {
    const mime = types.find(supported);
    return mime ? [{ container, mime }] : [];
  });
  const first = own[0];
  return mode === "voice" && first ? [{ container: "mp3", mime: first.mime }, ...own.filter(({ container }) => container === "mp4")] : own;
}

/** Bits a second that keep small text on a screen readable. */
export const bitrateOf = (quality: Quality) => (quality === "1080" ? 6_000_000 : 3_000_000);

/** "Recording 2026-12-31 07.10": no colons, because Windows refuses them. */
export function recordingName(date: Date, mode: Mode): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${mode === "screen" ? "Recording" : "Voice note"} ${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}.${two(date.getMinutes())}`;
}

/** Time that stops while the recording is paused. */
export class Stopwatch {
  private before = 0;
  private since: number | null = null;
  constructor(private readonly now: () => number = () => performance.now()) {}
  start(): void {
    this.since ??= this.now();
  }
  pause(): void {
    if (this.since !== null) this.before += this.now() - this.since;
    this.since = null;
  }
  get seconds(): number {
    return (this.before + (this.since === null ? 0 : this.now() - this.since)) / 1000;
  }
}
