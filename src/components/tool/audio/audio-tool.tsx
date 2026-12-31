"use client";

import { AudioLines, Ear, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { RoomLight } from "@/components/stage/viewer";
import { Waveform } from "@/components/stage/waveform";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { useBlobUrl } from "@/hooks/use-blob-url";
import { useMedia } from "@/hooks/use-media";
import { useRun, type Report, type Result } from "@/hooks/use-run";
import { audioCommand, type AudioFormat, type Clarity } from "@/lib/ffmpeg/commands";
import { withEngine } from "@/lib/ffmpeg/engine";
import { waveform } from "@/lib/media/probe";
import { clock } from "@/lib/media/time";
import { baseName, safeName } from "@/lib/save";
import { cn } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { useTray, type TrayFile } from "@/stores/tray";
import { RunPanel } from "../run-panel";
import { Chooser, EmptyTool, NameField, ToolFrame } from "../tool-frame";
import { Transport } from "../transport";

const TYPE: Record<AudioFormat, string> = { mp3: "audio/mpeg", wav: "audio/wav" };
const SAMPLE_SECONDS = 12;

/** The new sound beside the part of the old one that it was made from. */
interface Heard extends Result {
  from: number;
  length: number;
}

/** Two recordings on one clock. The switch changes what is heard and never where it is. */
function Listen({ entry, heard, clear }: { entry: TrayFile; heard: Heard | null; clear: boolean }) {
  const [side, setSide] = useState<"before" | "after">("after");
  const oldUrl = useBlobUrl(entry.file);
  const newUrl = useBlobUrl(heard?.blob ?? null);
  const old = useMedia<HTMLVideoElement>();
  const fresh = useMedia<HTMLAudioElement>();
  const [peaks, setPeaks] = useState<number[] | null>(null);
  useEffect(() => {
    setPeaks(null);
    setSide("after");
    if (!heard) return;
    let current = true;
    void waveform(heard.blob, heard.length).then((found) => current && setPeaks(found));
    return () => {
      current = false;
    };
  }, [heard]);

  const after = heard !== null && side === "after";
  const from = heard?.from ?? 0;
  const length = heard?.length ?? entry.probe?.duration ?? 0;
  const time = after ? fresh.time : Math.max(0, old.time - from);
  const playing = after ? fresh.playing : old.playing;
  const { pause: pauseOld, seek: seekOld, element: oldPlayer } = old;
  useEffect(() => {
    // The old recording goes on after the sample ends. Here both stop together.
    if (heard && old.playing && old.time >= from + length) {
      pauseOld();
      seekOld(from);
    }
  }, [heard, old.playing, old.time, from, length, pauseOld, seekOld]);

  function choose(next: "before" | "after") {
    if (next === side) return;
    const running = playing;
    old.pause();
    fresh.pause();
    if (next === "after") fresh.seek(time);
    else old.seek(from + time);
    setSide(next);
    const player = next === "after" ? fresh.element : oldPlayer;
    if (running) player?.play().catch(() => undefined);
  }
  function toggle() {
    if (after) return fresh.toggle();
    if (!old.playing && heard && (old.time < from || old.time >= from + length)) old.seek(from);
    old.toggle();
  }

  const all = entry.probe?.peaks ?? null;
  const total = entry.probe?.duration ?? 0;
  const oldPeaks = all && heard && total > 0 ? all.slice(Math.floor((from / total) * all.length), Math.max(Math.floor((from / total) * all.length) + 2, Math.ceil(((from + length) / total) * all.length))) : all;
  const row = (label: string, values: readonly number[] | null, on: boolean) => (
    <div className="relative min-h-0 flex-1">
      {values ? (
        <>
          <Waveform values={values} className={cn("absolute inset-0 size-full", on ? "text-white/28" : "text-white/15")} />
          {on ? <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - (length > 0 ? Math.min(1, time / length) : 0) * 100}% 0 0)` }}><Waveform values={values} className="size-full text-cyan" /></div> : null}
        </>
      ) : <div className="grid h-full place-items-center"><AudioLines className="size-10 text-white/40" strokeWidth={1.25} aria-hidden="true" /></div>}
      {heard ? <span className={cn("absolute top-0 left-0 rounded-full px-2.5 py-1 text-[11px] font-semibold", on ? "bg-white text-black" : "bg-black/60 text-white/70")}>{label}</span> : null}
    </div>
  );
  return (
    <div>
      <div className="screen">
        <RoomLight color="#06b6d4" source={null} time={time} />
        <div className="relative flex aspect-video flex-col gap-[6%] overflow-hidden rounded-2xl bg-[radial-gradient(circle_at_50%_120%,#0b4a5c,#05080d_70%)] px-[6%] py-[7%] shadow-[var(--screen-shadow),0_0_0_1px_rgb(255_255_255/0.14)]">
          {row("Before", oldPeaks, !after)}
          {heard ? row("After", peaks, after) : null}
        </div>
      </div>
      {oldUrl ? <video ref={old.ref} src={oldUrl} playsInline preload="auto" className="hidden" aria-label="The original sound" /> : null}
      {newUrl ? <audio key={newUrl} ref={fresh.ref} src={newUrl} preload="auto" aria-label="The new sound" /> : null}
      <Transport time={time} duration={length} playing={playing} onToggle={toggle} onSeek={(to) => (after ? fresh.seek(to) : old.seek(from + to))} />
      {heard ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div role="group" aria-label="What you hear" className="flex rounded-xl bg-track p-1">
            {(["before", "after"] as const).map((option) => <button key={option} type="button" aria-pressed={side === option} onClick={() => choose(option)} className={cn("h-10 rounded-[9px] px-5 text-sm font-semibold transition-colors", side === option ? "bg-ink text-canvas" : "text-muted hover:text-ink")}>{option === "before" ? "Before" : "After"}</button>)}
          </div>
          <p className="text-[13px] text-muted">{heard.length < total - 1 ? `A sample from ${clock(from)} to ${clock(from + heard.length)}.` : clear ? "Switch while it plays to hear the difference." : ""}</p>
        </div>
      ) : null}
    </div>
  );
}

function Extractor({ entry, files, onPick }: { entry: TrayFile; files: readonly TrayFile[]; onPick: (id: string) => void }) {
  const { file, probe } = entry;
  const log = useAccount((state) => state.log);
  const [format, setFormat] = useState<AudioFormat>("mp3");
  const [clarity, setClarity] = useState<Clarity>("gentle");
  const [name, setName] = useState(baseName(file.name));
  const full = useRun<Heard>();
  const sample = useRun<Heard>();
  const { reset: resetFull } = full;
  const { reset: resetSample } = sample;
  useEffect(() => {
    resetFull();
    resetSample();
  }, [format, clarity, resetFull, resetSample]);

  const make = (signal: AbortSignal, report: Report, part: { start: number; length: number } | undefined, as: AudioFormat) =>
    withEngine([file], signal, async (work): Promise<Heard> => {
      const info = await work.probe(work.inputs[0]!);
      if (!info.audio) throw new Error("There is no sound in this video.");
      const length = part?.length ?? info.duration;
      const output = work.output(`sound.${as}`);
      await work.run(audioCommand(work.inputs[0]!, output, as, clarity, part), length, (share) => report(clarity === "off" ? "Taking the sound out" : "Clearing the voice", share));
      return { blob: await work.take(output, TYPE[as]), name: `${safeName(name, "sound")}.${as}`, from: part?.start ?? 0, length };
    });
  const duration = probe?.duration ?? 0;
  /** The middle of a recording says more about it than its first seconds, when people are still sitting down. */
  const start = Math.max(0, Math.min(duration - SAMPLE_SECONDS, duration * 0.4));
  const heard = full.state.status === "done" ? full.state.result : sample.state.status === "done" ? sample.state.result : null;
  const trying = sample.state.status === "working";
  return (
    <ToolFrame
      settings={
        <>
          <Segmented label="Voice clarity" value={clarity} onChange={setClarity} options={[{ value: "off", label: "Off" }, { value: "gentle", label: "Gentle" }, { value: "strong", label: "Strong" }]} />
          <p className="-mt-3 text-[13px] leading-relaxed text-muted">{{ off: "The sound stays exactly as it was recorded.", gentle: "Takes out rumble and light hiss, and brings voices to an even level.", strong: "For fans, air conditioning and traffic. Music may sound thin." }[clarity]}</p>
          {clarity !== "off" && duration > SAMPLE_SECONDS * 1.5 ? (
            <Button className="w-full" disabled={trying || full.state.status === "working"} onClick={() => void sample.run((signal, report) => make(signal, report, { start, length: SAMPLE_SECONDS }, "wav"))}>{trying ? <LoaderCircle className="animate-spin" /> : <Ear strokeWidth={1.75} />}{trying ? "Making a sample" : `Try ${SAMPLE_SECONDS} seconds first`}</Button>
          ) : null}
          {sample.state.status === "failed" ? <p role="alert" className="text-[13px] font-medium text-rose-ink">{sample.state.message}</p> : null}
          <Segmented label="Save as" value={format} onChange={setFormat} options={[{ value: "mp3", label: "MP3, 192 kbps" }, { value: "wav", label: "WAV, lossless" }]} />
          <NameField value={name} onChange={setName} ending={`.${format}`} />
          <RunPanel action={clarity === "off" ? "Take the sound out" : "Clear the voice"} state={full.state} disabled={trying || probe === null} onRun={() => void full.run((signal, report) => make(signal, report, undefined, format)).then((result) => result && void log("AUDIO_STUDIO", 1, file.size, result.blob.size))} onCancel={full.cancel} />
        </>
      }
    >
      <Chooser files={files} value={entry.id} onChange={onPick} kinds={["video", "audio"]} />
      <Listen entry={entry} heard={heard} clear={clarity !== "off"} />
    </ToolFrame>
  );
}

export default function AudioTool() {
  const files = useTray((state) => state.files).filter((entry) => entry.kind !== "image");
  const [picked, setPicked] = useState<string | null>(null);
  const entry = files.find((file) => file.id === picked) ?? files.at(-1);
  return entry ? <Extractor key={entry.id} entry={entry} files={files} onPick={setPicked} /> : <EmptyTool slug="audio-studio" />;
}
