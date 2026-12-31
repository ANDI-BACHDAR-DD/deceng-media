"use client";

import { bitrateOf, Stopwatch, type Format, type Mode, type Quality } from "./formats";

export interface Wishes {
  mode: Mode;
  microphone: boolean;
  computerSound: boolean;
  quality: Quality;
  format: Format;
}
export type Source = "microphone" | "computer";
export class RecorderError extends Error {}

type DisplayOptions = DisplayMediaStreamOptions & { systemAudio?: "include" | "exclude"; surfaceSwitching?: "include"; selfBrowserSurface?: "include" };

const named = (problem: unknown) => (problem instanceof DOMException ? problem.name : "");

/** One recording: what is captured, how loud it is, and the file that comes out of it. */
export class Session {
  /** What the screen shows, without sound, so that nobody hears an echo of themselves. */
  readonly preview: MediaStream | null;
  readonly wholeScreen: boolean;
  readonly watch = new Stopwatch();
  onEnded: (() => void) | null = null;
  private readonly chunks: Blob[] = [];
  private bytes = 0;
  private recorder: MediaRecorder | null = null;

  private constructor(readonly wishes: Wishes, private readonly tracks: MediaStreamTrack[], private readonly video: MediaStreamTrack | null, private readonly sound: MediaStreamTrack | null, private readonly context: AudioContext | null, private readonly meters: Partial<Record<Source, AnalyserNode>>) {
    this.preview = video ? new MediaStream([video]) : null;
    this.wholeScreen = video?.getSettings().displaySurface === "monitor";
    // The browser has a button of its own to stop sharing.
    video?.addEventListener("ended", () => this.onEnded?.());
  }

  /** Asks for the screen first: browsers allow that only right after a click, and the microphone at any time. */
  static async open(wishes: Wishes): Promise<Session> {
    const tracks: MediaStreamTrack[] = [];
    try {
      let display: MediaStream | null = null;
      if (wishes.mode === "screen") {
        const height = Number(wishes.quality);
        const options: DisplayOptions = {
          video: { frameRate: { ideal: 30, max: 30 }, height: { ideal: height, max: height } },
          audio: wishes.computerSound ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
          systemAudio: wishes.computerSound ? "include" : "exclude",
          surfaceSwitching: "include",
          selfBrowserSurface: "include",
        };
        display = await navigator.mediaDevices.getDisplayMedia(options).catch((problem: unknown) => {
          if (named(problem) === "NotAllowedError") throw new RecorderError("No screen was chosen. On a Mac, the browser also needs permission under System Settings, Privacy & Security, Screen Recording.");
          throw new RecorderError("This browser couldn't share the screen.");
        });
        tracks.push(...display.getTracks());
      }
      let voice: MediaStream | null = null;
      if (wishes.mode === "voice" || wishes.microphone) {
        voice = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).catch((problem: unknown) => {
          if (named(problem) === "NotFoundError") throw new RecorderError("No microphone was found. Plug one in, or switch the microphone off.");
          throw new RecorderError("The microphone is blocked for this site. Allow it beside the address of the page, or switch it off here.");
        });
        tracks.push(...voice.getTracks());
      }
      const inputs: [Source, MediaStream][] = [];
      if (voice) inputs.push(["microphone", voice]);
      if (display && display.getAudioTracks().length > 0) inputs.push(["computer", new MediaStream(display.getAudioTracks())]);
      const meters: Partial<Record<Source, AnalyserNode>> = {};
      let context: AudioContext | null = null;
      let sound: MediaStreamTrack | null = null;
      if (inputs.length > 0) {
        // Both sounds go into one track. Most players would play only the first of two.
        context = new AudioContext({ sampleRate: 48_000 });
        await context.resume();
        const mix = context.createMediaStreamDestination();
        for (const [source, stream] of inputs) {
          const node = context.createMediaStreamSource(stream);
          const meter = context.createAnalyser();
          meter.fftSize = 1024;
          node.connect(meter);
          node.connect(mix);
          meters[source] = meter;
        }
        sound = mix.stream.getAudioTracks()[0] ?? null;
      }
      return new Session(wishes, tracks, display?.getVideoTracks()[0] ?? null, sound, context, meters);
    } catch (problem) {
      tracks.forEach((track) => track.stop());
      throw problem;
    }
  }

  get sources(): Source[] {
    return (["microphone", "computer"] as const).filter((source) => this.meters[source]);
  }
  get size(): number {
    return this.bytes;
  }

  /** From 0 to 1, as an ear would judge it. */
  level(source: Source): number {
    const meter = this.meters[source];
    if (!meter) return 0;
    const wave = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(wave);
    const power = Math.sqrt(wave.reduce((sum, value) => sum + value * value, 0) / wave.length);
    return Math.min(1, Math.max(0, (20 * Math.log10(power + 1e-6) + 60) / 54));
  }

  start(): void {
    const stream = new MediaStream([this.video, this.sound].filter((track) => track !== null));
    const recorder = new MediaRecorder(stream, { mimeType: this.wishes.format.mime, audioBitsPerSecond: 128_000, ...(this.video ? { videoBitsPerSecond: bitrateOf(this.wishes.quality) } : {}) });
    recorder.addEventListener("dataavailable", ({ data }) => {
      if (data.size === 0) return;
      this.chunks.push(data);
      this.bytes += data.size;
    });
    this.recorder = recorder;
    // In steps of a second: the browser can put finished parts on the disk, and a crash of the encoder costs a second and not an hour.
    recorder.start(1000);
    this.watch.start();
  }
  pause(): void {
    if (this.recorder?.state !== "recording") return;
    this.recorder.pause();
    this.watch.pause();
  }
  resume(): void {
    if (this.recorder?.state !== "paused") return;
    this.recorder.resume();
    this.watch.start();
  }

  async stop(): Promise<Blob> {
    this.onEnded = null;
    this.watch.pause();
    const recorder = this.recorder;
    if (recorder && recorder.state !== "inactive") {
      await new Promise<void>((resolve) => {
        recorder.addEventListener("stop", () => resolve(), { once: true });
        recorder.stop();
      });
    }
    this.close();
    return new Blob(this.chunks, { type: this.wishes.format.mime.split(";")[0] });
  }
  /** Lets go of the screen and the microphone, so that the signs of the browser go out. */
  close(): void {
    this.onEnded = null;
    this.tracks.forEach((track) => track.stop());
    void this.context?.close().catch(() => undefined);
  }
}
