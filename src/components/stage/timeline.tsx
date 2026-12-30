"use client";

import { AudioLines, FileVideo2, Image as ImageIcon, LoaderCircle, X } from "lucide-react";
import { memo, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { Probe } from "@/lib/media/probe";
import { clock, rulerStep } from "@/lib/media/time";
import { shareOf, type Placed } from "@/lib/media/timeline";
import { cn } from "@/lib/utils";
import type { TrayFile } from "@/stores/tray";
import { SAMPLES, Scene } from "./scenes";
import type { Deck } from "./use-deck";
import { speech, Waveform } from "./waveform";

const EDGE = { video: "border-violet/70 bg-violet/15", audio: "border-cyan/70 bg-cyan/12", image: "border-rose/70 bg-rose/12" } as const;
const TITLE = { video: "bg-violet-deep text-white", audio: "bg-[#0e7490] text-white", image: "bg-[#be123c] text-white" } as const;

function Ruler({ clip }: { clip: Placed }) {
  // Marks count from the start of each clip, because that is the time its own tools will use.
  const step = rulerStep(clip.duration, Math.max(1, Math.round(clip.width * 10)));
  const marks = Array.from({ length: Math.min(40, Math.floor(clip.duration / step) + 1) }, (_, index) => index * step).filter((time) => time < clip.duration * 0.94);
  return (
    <div className="absolute inset-y-0 border-l border-line-strong" style={{ left: `${clip.left * 100}%`, width: `${clip.width * 100}%` }}>
      {marks.map((time) => <span key={time} className={cn("absolute top-0 pl-1.5 font-mono text-[10.5px] leading-5 text-faint tabular-nums", time > 0 && "hidden border-l border-line sm:block")} style={{ left: `${(time / clip.duration) * 100}%` }}>{clock(time)}</span>)}
    </div>
  );
}

const Clip = memo(function Clip({ clip, name, kind, active, current, busy, picture, sound, words, onRemove }: { clip: Placed; name: string; kind: TrayFile["kind"]; active: boolean; /** The playhead is in it. On a touch screen only this one shows its button. */ current?: boolean; busy?: boolean; picture: ReactNode; sound: ReactNode; words?: ReactNode; onRemove?: () => void }) {
  return (
    <div className="group absolute inset-y-0 px-[2px]" style={{ left: `${clip.left * 100}%`, width: `${clip.width * 100}%` }}>
      <div className={cn("flex h-[104px] flex-col overflow-hidden rounded-[10px] border transition-[box-shadow]", EDGE[kind], active && "shadow-[0_0_0_1.5px_var(--ink)]")}>
        <p className={cn("flex h-[19px] shrink-0 items-center gap-1 px-2 text-[10.5px] font-semibold", TITLE[kind])}><span className="truncate">{name}</span>{busy ? <LoaderCircle className="ml-auto size-3 shrink-0 animate-spin" aria-label="Reading" /> : null}</p>
        {picture ? <div className={cn("min-h-0 overflow-hidden", sound ? "h-[46px] shrink-0" : "flex-1")}>{picture}</div> : null}
        {sound ? <div className="min-h-0 flex-1 px-0.5 py-1">{sound}</div> : null}
      </div>
      {words}
      {onRemove ? <button type="button" aria-label={`Remove ${name}`} onPointerDown={(event) => event.stopPropagation()} onClick={onRemove} className={cn("absolute -top-2 right-0 z-10 size-7 place-items-center rounded-full bg-ink text-canvas shadow-float transition-opacity hoverable:grid hoverable:opacity-0 hoverable:group-focus-within:opacity-100 hoverable:group-hover:opacity-100", current ? "grid" : "hidden")}><X className="size-3.5" /></button> : null}
    </div>
  );
});

const sounds = Object.fromEntries(SAMPLES.map((sample, index) => [sample.id, speech(Math.round(sample.duration * 14), index + 1)]));

function SampleClip({ clip, active }: { clip: Placed; active: boolean }) {
  const sample = SAMPLES.find((one) => one.id === clip.id);
  if (!sample) return null;
  return (
    <Clip
      clip={clip}
      name={sample.name}
      kind={sample.kind}
      active={active}
      picture={<div className="flex h-full">{Array.from({ length: sample.frames }, (_, index) => <Scene key={index} id={sample.id} time={((index + 0.6) / sample.frames) * sample.duration} className={cn("h-full min-w-0 flex-1", index % 3 > 0 && "max-sm:hidden")} />)}</div>}
      sound={sample.kind === "video" ? <Waveform values={sounds[sample.id] ?? []} className="size-full text-violet-ink" /> : null}
      words={
        <div className="relative mt-1.5 hidden h-6 md:block">
          {sample.lines.map(([from, to, text]) => <span key={from} className="absolute inset-y-0 truncate rounded-md bg-track px-2 text-[11px] leading-6 text-muted" style={{ left: `${(from / sample.duration) * 100}%`, width: `${((to - from) / sample.duration) * 100}%` }}>{text}</span>)}
        </div>
      }
    />
  );
}

/** As many frames as fit without squeezing them, taken evenly from the whole. The timeline is about 1,240 pixels wide at most. */
function Strip({ strip, share, tall, aspect }: { strip: NonNullable<Probe["strip"]>; share: number; tall: number; aspect: number }) {
  const count = Math.max(1, Math.min(24, Math.round((share * 1240) / (tall * Math.min(2.3, Math.max(0.25, aspect))))));
  return (
    <div className="flex size-full">
      {Array.from({ length: count }, (_, index) => {
        const frame = Math.min(strip.frames - 1, Math.floor(((index + 0.5) / count) * strip.frames));
        return <span key={index} className={cn("min-w-0 flex-1", index % 3 > 0 && "max-sm:hidden")} style={{ backgroundImage: `url(${strip.url})`, backgroundSize: `${strip.frames * 100}% 100%`, backgroundPosition: `${strip.frames > 1 ? (frame / (strip.frames - 1)) * 100 : 0}% 0` }} />;
      })}
    </div>
  );
}

function FileClip({ clip, entry, active, current, onRemove }: { clip: Placed; entry: TrayFile; active: boolean; current: boolean; onRemove: () => void }) {
  const { probe, kind } = entry;
  const picture =
    probe?.strip ? <Strip strip={probe.strip} share={clip.width} tall={kind === "image" ? 84 : 46} aspect={probe.width / probe.height} /> : kind === "audio" ? null : (
      <div className="grid h-full place-items-center text-muted">{probe?.playable === false ? <FileVideo2 className="size-5" strokeWidth={1.5} aria-hidden="true" /> : kind === "image" ? <ImageIcon className="size-5" strokeWidth={1.5} aria-hidden="true" /> : null}</div>
    );
  const sound = probe?.peaks ? <Waveform values={probe.peaks} className={cn("size-full", kind === "audio" ? "text-cyan-ink" : "text-violet-ink")} /> : kind === "audio" ? <div className="grid h-full place-items-center"><AudioLines className="size-5 text-cyan-ink" strokeWidth={1.5} aria-hidden="true" /></div> : null;
  return <Clip clip={clip} name={entry.file.name} kind={kind} active={active} busy={probe === null || (probe.playable && kind !== "image" && !probe.strip && !probe.peaks && probe.duration > 0 && probe.duration < 2400 && kind === "video")} picture={picture} sound={sound} current={current} onRemove={onRemove} />;
}

/** Clips on a ruler under one playhead. Drag anywhere to move it; with a mouse, the example follows the pointer by itself. */
export function Timeline({ deck, placed, files, onRemove }: { deck: Deck; placed: readonly Placed[]; files: readonly TrayFile[]; onRemove: (id: string) => void }) {
  const area = useRef<HTMLDivElement>(null);
  const example = files.length === 0;
  const move = (event: PointerEvent) => {
    const box = area.current?.getBoundingClientRect();
    if (box) deck.seek((event.clientX - box.left) / box.width);
  };
  function press(event: KeyboardEvent) {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (by) deck.step(by * (event.shiftKey ? 5 : 0.5));
    else if (event.key === " ") deck.toggle();
    else if (event.key === "Home") deck.seek(0);
    else if (event.key === "End") deck.seek(1);
    else return;
    event.preventDefault();
  }
  const { clip } = deck;
  return (
    <div
      ref={area}
      role="slider"
      tabIndex={0}
      aria-label="Playhead"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(deck.share * 100)}
      aria-valuetext={clip ? `${clock(deck.time)} in ${files.find((file) => file.id === clip.id)?.file.name ?? SAMPLES.find((sample) => sample.id === clip.id)?.name ?? "clip"}` : "empty"}
      onKeyDown={press}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        deck.pause();
        move(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event);
        else if (example && event.pointerType === "mouse") {
          deck.pause();
          move(event);
        }
      }}
      className={cn("relative cursor-ew-resize touch-pan-y rounded-lg select-none", example ? "h-[132px] sm:h-[162px]" : "h-[132px]")}
    >
      <div className="absolute inset-x-0 top-0 h-5" aria-hidden="true">{placed.map((one) => <Ruler key={one.id} clip={one} />)}</div>
      <div className="absolute inset-x-0 top-7 bottom-0">
        {placed.map((one) => {
          const entry = files.find((file) => file.id === one.id);
          return entry ? <FileClip key={one.id} clip={one} entry={entry} active={files.length > 1 && clip?.id === one.id} current={clip?.id === one.id} onRemove={() => onRemove(one.id)} /> : <SampleClip key={one.id} clip={one} active={false} />;
        })}
      </div>
      {clip ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-10 w-0" style={{ left: `${shareOf(clip, deck.time) * 100}%` }}>
          <div className="absolute inset-y-0 -left-px w-[2px] bg-cyan shadow-[0_0_14px_1px_#06b6d4]" />
          <div className="absolute -top-0.5 -left-[7px] h-[15px] w-[14px] rounded-t-[4px] rounded-b-[7px] bg-cyan" />
        </div>
      ) : null}
    </div>
  );
}
