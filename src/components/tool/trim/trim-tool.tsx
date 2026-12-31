"use client";

import { ArrowLeft, ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RoomLight } from "@/components/stage/viewer";
import { Waveform } from "@/components/stage/waveform";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { SwitchField } from "@/components/ui/switch";
import { useBlobUrl } from "@/hooks/use-blob-url";
import { useMedia } from "@/hooks/use-media";
import { useRun, type Result } from "@/hooks/use-run";
import { canCutInstantly, cutCommand, GIF_SECONDS, instantCutCommand, type Cut, type CutFormat } from "@/lib/ffmpeg/commands";
import { withEngine } from "@/lib/ffmpeg/engine";
import { plural } from "@/lib/format";
import { clock, parseTime, timecode } from "@/lib/media/time";
import { baseName, safeName } from "@/lib/save";
import { cn } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { useTray, type TrayFile } from "@/stores/tray";
import { RunPanel } from "../run-panel";
import { EmptyTool, NameField, ToolFrame } from "../tool-frame";
import { Transport } from "../transport";
import { Unseen } from "../unseen";
import { RangeStrip, SHORTEST, type Range } from "./range-strip";
import { FilePicker } from "@/components/tray/file-picker";

const SPEEDS = ["0.75", "1", "1.25", "1.5", "2"] as const;
const TYPE: Record<CutFormat, string> = { mp4: "video/mp4", mp3: "audio/mpeg", gif: "image/gif" };
interface Made extends Result {
  note: string | null;
}

function TimeField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const parsed = text === null ? value : parseTime(text);
  const commit = () => {
    if (text !== null && parsed !== null) onChange(parsed);
    setText(null);
  };
  return (
    <label className="flex-1">
      <span className="mb-1.5 block text-[13px] font-medium text-muted">{label}</span>
      <input value={text ?? timecode(value)} inputMode="decimal" aria-invalid={parsed === null} onFocus={(event) => event.target.select()} onChange={(event) => setText(event.target.value)} onBlur={commit} onKeyDown={(event) => event.key === "Enter" && commit()} className="h-11 w-full rounded-xl border border-line-strong bg-canvas px-3 font-mono text-base tabular-nums focus:border-violet aria-invalid:border-rose sm:text-sm" />
    </label>
  );
}

/** Plays the part that stays, at the chosen speed. */
function Editor({ entry, range, onRange, speed }: { entry: TrayFile; range: Range; onRange: (range: Range) => void; speed: number }) {
  const url = useBlobUrl(entry.file);
  const media = useMedia<HTMLVideoElement>();
  const { element, time, playing, seek, pause } = media;
  const duration = entry.probe?.duration ?? 0;
  useEffect(() => {
    if (!element) return;
    element.playbackRate = speed;
    element.preservesPitch = true;
  }, [element, speed]);
  useEffect(() => {
    if (playing && time >= range.end - 0.01) {
      pause();
      seek(range.start);
    }
  }, [playing, time, range, pause, seek]);
  const toggle = () => {
    if (!playing && (time < range.start || time >= range.end - 0.05)) seek(range.start);
    media.toggle();
  };
  const change = (next: Range, moved: "start" | "end") => {
    pause();
    onRange(next);
    // The picture shows the frame under the handle that moves.
    seek(moved === "start" ? next.start : Math.max(next.start, next.end - 0.04));
  };
  const clean = (next: Range): Range => {
    const start = Math.min(Math.max(0, next.start), duration - SHORTEST);
    return { start, end: Math.min(duration, Math.max(start + SHORTEST, next.end)) };
  };
  const blind = entry.probe?.playable === false;
  return (
    <div>
      {blind ? <Unseen /> : <><div className="screen">
        <RoomLight color={entry.kind === "audio" ? "#06b6d4" : null} source={element} time={time} />
        <div className="relative aspect-video overflow-hidden rounded-2xl bg-black shadow-[var(--screen-shadow),0_0_0_1px_rgb(255_255_255/0.14)]">
          {url ? <video key={url} ref={media.ref} src={url} playsInline preload="auto" onClick={toggle} className={cn("size-full object-contain", entry.kind === "audio" && "opacity-0")} aria-label={entry.file.name} /> : null}
          {entry.kind === "audio" && entry.probe?.peaks ? <div className="pointer-events-none absolute inset-x-[8%] inset-y-[26%]"><Waveform values={entry.probe.peaks} className="size-full text-cyan" /></div> : null}
        </div>
      </div>
      <Transport time={Math.max(0, time - range.start) / speed} duration={(range.end - range.start) / speed} playing={playing} onToggle={toggle} onSeek={(to) => seek(range.start + to * speed)} /></>}
      <div className="glass mt-5 rounded-2xl p-4 sm:p-5">
        <RangeStrip probe={entry.probe} duration={duration} range={range} time={time} onRange={change} onSeek={seek} />
        <div className="mt-6 flex items-end gap-3">
          <TimeField label="Start" value={range.start} onChange={(start) => change(clean({ start, end: Math.max(range.end, start + SHORTEST) }), "start")} />
          <TimeField label="End" value={range.end} onChange={(end) => change(clean({ start: Math.min(range.start, Math.max(0, end - SHORTEST)), end }), "end")} />
          <Button className="h-11" onClick={() => onRange({ start: 0, end: duration })} disabled={range.start === 0 && range.end === duration}>Whole clip</Button>
        </div>
      </div>
    </div>
  );
}

/** A file that only the engine can open. Its length is needed before anything can be cut. */
function Reader({ entry }: { entry: TrayFile }) {
  const learn = useTray((state) => state.learn);
  const [state, setState] = useState<"idle" | "busy" | string>("idle");
  async function read() {
    setState("busy");
    try {
      const info = await withEngine([entry.file], new AbortController().signal, (work) => work.probe(work.inputs[0]!));
      learn(entry.id, { duration: info.duration, width: info.video?.width ?? 0, height: info.video?.height ?? 0 });
    } catch (problem) {
      setState(problem instanceof Error ? problem.message : "This file couldn't be read.");
    }
  }
  return (
    <Unseen>
      <Button variant="ink" className="mt-5 bg-white text-black" disabled={state === "busy"} onClick={() => void read()}>{state === "busy" ? <LoaderCircle className="animate-spin" /> : null}{state === "busy" ? "Reading" : "Read its length"}</Button>
      {state !== "idle" && state !== "busy" ? <p role="alert" className="mt-3 text-sm text-white/80">{state}</p> : null}
    </Unseen>
  );
}

function Studio({ files }: { files: readonly TrayFile[] }) {
  const log = useAccount((state) => state.log);
  const [order, setOrder] = useState<string[]>([]);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [ranges, setRanges] = useState<Record<string, Range>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>("1");
  const [wanted, setFormat] = useState<CutFormat>("mp4");
  const [instant, setInstant] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const { state, run, cancel, reset } = useRun<Made>();

  // The tray decides which clips there are, and this tool in which order they play.
  const clips = useMemo(() => {
    const known = order.flatMap((id) => files.find((file) => file.id === id) ?? []);
    return [...known, ...files.filter((file) => !order.includes(file.id))];
  }, [files, order]);
  const entry = clips.find((clip) => clip.id === picked) ?? clips[0]!;
  const rangeOf = useCallback((clip: TrayFile): Range => ranges[clip.id] ?? { start: 0, end: clip.probe?.duration ?? 0 }, [ranges]);
  const used = clips.filter((clip) => !skipped.has(clip.id));
  const allSound = used.every((clip) => clip.kind === "audio");
  const format: CutFormat = allSound ? "mp3" : wanted;
  const rate = Number(speed);
  const length = used.reduce((sum, clip) => sum + rangeOf(clip).end - rangeOf(clip).start, 0) / rate;
  const unread = used.filter((clip) => !(clip.probe && clip.probe.duration > 0));
  const mayBeInstant = used.length === 1 && rate === 1 && format === "mp4";
  const tooLong = format === "gif" && length > GIF_SECONDS + 0.05;
  const suggested = `${baseName((used[0] ?? entry).file.name)} ${used.length > 1 ? "joined" : "cut"}`;
  const fingerprint = JSON.stringify([used.map((clip) => [clip.id, rangeOf(clip)]), speed, format, instant]);
  useEffect(reset, [fingerprint, reset]);

  function move(id: string, by: number) {
    const ids = clips.map((clip) => clip.id);
    const from = ids.indexOf(id);
    const to = from + by;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    setOrder(ids);
  }

  const start = () =>
    run((signal, report) =>
      withEngine(used.map((clip) => clip.file), signal, async (work) => {
        const cuts: Cut[] = [];
        for (const [index, clip] of used.entries()) {
          const info = await work.probe(work.inputs[index]!);
          const range = rangeOf(clip);
          if (!info.audio && !info.video) throw new Error(`“${clip.file.name}” holds neither pictures nor sound.`);
          cuts.push({ input: work.inputs[index]!, ...range, info });
        }
        const output = work.output(`result.${format}`);
        const direct = instant && mayBeInstant && canCutInstantly(cuts[0]!.info);
        await work.run(direct ? instantCutCommand(cuts[0]!, output) : cutCommand(cuts, rate, format, output), length, (share) => report(direct ? "Cutting" : format === "gif" ? "Drawing the GIF" : used.length > 1 ? "Joining" : "Cutting", share));
        const blob = await work.take(output, TYPE[format]);
        return { blob, name: `${safeName(name ?? suggested, "clip")}.${format}`, note: instant && mayBeInstant && !direct ? "This format had to be encoded again, so the cut is exact and took longer." : null };
      }),
    ).then((result) => result && void log("TRIM_MERGE", used.length, used.reduce((sum, clip) => sum + clip.file.size, 0), result.blob.size));

  return (
    <ToolFrame
      settings={
        <>
          <Segmented label="Speed" value={speed} onChange={setSpeed} options={SPEEDS.map((value) => ({ value, label: `${value}×` }))} />
          {allSound ? null : <Segmented label="Save as" value={wanted} onChange={setFormat} options={[{ value: "mp4", label: "Video" }, { value: "mp3", label: "Sound" }, { value: "gif", label: "GIF" }]} />}
          {mayBeInstant ? <SwitchField label="Instant cut" hint="Takes a second and changes nothing in the picture. The start may move back by a moment." checked={instant} onChange={setInstant} /> : null}
          <dl className="flex items-baseline justify-between border-y py-4"><dt className="text-sm text-muted">{used.length > 1 ? `${plural(used.length, "clip")} together` : "Length"}</dt><dd className="font-mono text-lg tabular-nums">{timecode(length)}</dd></dl>
          {tooLong ? <p role="alert" className="text-[13px] font-medium text-rose-ink">A GIF can be up to {GIF_SECONDS} seconds long. Longer ones grow larger than the video.</p> : null}
          {unread.length > 0 ? <p className="text-[13px] text-muted">“{unread[0]!.file.name}” has to be read first.</p> : null}
          <NameField value={name ?? suggested} onChange={setName} ending={`.${format}`} />
          <RunPanel action={format === "gif" ? "Make the GIF" : used.length > 1 ? `Join ${plural(used.length, "clip")}` : "Cut the clip"} state={state} disabled={used.length === 0 || unread.length > 0 || tooLong} onRun={() => void start()} onCancel={cancel}>
            {state.status === "done" && state.result.note ? <p className="mt-3 text-[13px] text-muted">{state.result.note}</p> : null}
          </RunPanel>
        </>
      }
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="min-w-0 truncate font-semibold" title={entry.file.name}>{entry.file.name}</p>
        <FilePicker kinds={["video", "audio"]}>{(open) => <Button size="sm" onClick={open}>Add a clip</Button>}</FilePicker>
      </div>
      {entry.probe === null ? <div className="grid aspect-video place-items-center rounded-2xl bg-black text-white/70" role="status"><LoaderCircle className="size-6 animate-spin" aria-label="Reading the clip" /></div> : !(entry.probe.duration > 0) ? <Reader key={entry.id} entry={entry} /> : <Editor key={entry.id} entry={entry} range={rangeOf(entry)} speed={rate} onRange={(range) => setRanges((old) => ({ ...old, [entry.id]: range }))} />}
      {clips.length > 1 ? (
        <ol className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Clips in their order">
          {clips.map((clip, index) => {
            const range = rangeOf(clip);
            const off = skipped.has(clip.id);
            const small = "grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-raised-2 hover:text-ink disabled:opacity-30 [&_svg]:size-4";
            return (
              <li key={clip.id} className={cn("glass rounded-xl p-2 transition-[border-color]", clip.id === entry.id && "border-violet")}>
                <button type="button" onClick={() => setPicked(clip.id)} aria-pressed={clip.id === entry.id} className={cn("block w-full rounded-lg text-left", off && "opacity-40")}>
                  <span className="block h-[72px] overflow-hidden rounded-lg bg-track">{clip.probe?.strip ? <span className="block size-full bg-cover" style={{ backgroundImage: `url(${clip.probe.strip.url})`, backgroundSize: `${(clip.probe.strip.frames / 2) * 100}% 100%` }} /> : clip.probe?.peaks ? <Waveform values={clip.probe.peaks} className="size-full text-cyan-ink" /> : null}</span>
                  <span className="mt-2 flex items-baseline gap-2 px-1"><span className="font-mono text-xs text-faint">{index + 1}</span><span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{clip.file.name}</span><span className="font-mono text-xs text-muted tabular-nums">{clock(range.end - range.start)}</span></span>
                </button>
                <div className="mt-1 flex">
                  <button type="button" className={small} aria-label={`Move ${clip.file.name} earlier`} disabled={index === 0} onClick={() => move(clip.id, -1)}><ArrowLeft /></button>
                  <button type="button" className={small} aria-label={`Move ${clip.file.name} later`} disabled={index === clips.length - 1} onClick={() => move(clip.id, 1)}><ArrowRight /></button>
                  <button type="button" className={cn(small, "ml-auto")} aria-pressed={off} aria-label={off ? `Use ${clip.file.name}` : `Leave out ${clip.file.name}`} onClick={() => setSkipped((old) => { const next = new Set(old); if (!next.delete(clip.id)) next.add(clip.id); return next; })}>{off ? <EyeOff /> : <Eye />}</button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
    </ToolFrame>
  );
}

export default function TrimTool() {
  const files = useTray((state) => state.files);
  const clips = useMemo(() => files.filter((entry) => entry.kind !== "image"), [files]);
  return clips.length > 0 ? <Studio files={clips} /> : <EmptyTool slug="trim-merge" />;
}
