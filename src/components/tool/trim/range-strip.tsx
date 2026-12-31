"use client";

import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { Waveform } from "@/components/stage/waveform";
import type { Probe } from "@/lib/media/probe";
import { clock, timecode } from "@/lib/media/time";
import { cn } from "@/lib/utils";

export interface Range {
  start: number;
  end: number;
}
/** Shorter than this, there is nothing to see or to hear. */
export const SHORTEST = 0.2;

/** A film strip with a handle at both ends of the part that stays, and the playhead in between. */
export function RangeStrip({ probe, duration, range, time, onRange, onSeek }: { probe: Probe | null; duration: number; range: Range; time: number; onRange: (range: Range, moved: "start" | "end") => void; onSeek: (time: number) => void }) {
  const area = useRef<HTMLDivElement>(null);
  const share = (seconds: number) => `${(Math.min(duration, Math.max(0, seconds)) / duration) * 100}%`;
  const timeAt = (event: PointerEvent) => {
    const box = area.current!.getBoundingClientRect();
    return Math.min(duration, Math.max(0, ((event.clientX - box.left) / box.width) * duration));
  };
  const put = (side: "start" | "end", to: number) => {
    const next = side === "start" ? { start: Math.max(0, Math.min(to, range.end - SHORTEST)), end: range.end } : { start: range.start, end: Math.min(duration, Math.max(to, range.start + SHORTEST)) };
    onRange(next, side);
  };
  const press = (side: "start" | "end") => (event: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    put(side, range[side] + by * (event.shiftKey ? 1 : 0.1));
  };
  const handle = (side: "start" | "end") => (
    <div
      role="slider" tabIndex={0} aria-label={side === "start" ? "Start" : "End"} aria-valuemin={0} aria-valuemax={Math.round(duration * 100) / 100} aria-valuenow={Math.round(range[side] * 100) / 100} aria-valuetext={timecode(range[side])}
      onKeyDown={press(side)}
      onPointerDown={(event) => {
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && put(side, timeAt(event))}
      className={cn("absolute -inset-y-1 z-20 w-10 cursor-ew-resize touch-none", side === "start" ? "-translate-x-[26px]" : "-translate-x-[14px]")} style={{ left: share(range[side]) }}
    >
      <span className={cn("absolute inset-y-0 flex w-[14px] items-center justify-center bg-violet", side === "start" ? "left-[12px] rounded-l-[9px]" : "right-[12px] rounded-r-[9px]")}><span className="h-6 w-[2px] rounded-full bg-white" /></span>
    </div>
  );
  return (
    <div className="px-3.5 select-none">
      <div className="mb-2 flex justify-between font-mono text-[11px] text-faint tabular-nums" aria-hidden="true"><span>0:00</span><span>{clock(duration)}</span></div>
      <div
        ref={area}
        className="relative h-[92px] cursor-pointer touch-pan-y"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          onSeek(timeAt(event));
        }}
        onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && onSeek(timeAt(event))}
      >
        <div className="flex h-full flex-col overflow-hidden rounded-md bg-track">
          {probe?.strip ? <div className="min-h-0 flex-1 bg-[length:100%_100%]" style={{ backgroundImage: `url(${probe.strip.url})` }} /> : null}
          {probe?.peaks ? <Waveform values={probe.peaks} className={cn("w-full", probe.strip ? "h-[34px] shrink-0 text-violet-ink" : "min-h-0 flex-1 text-cyan-ink")} /> : null}
        </div>
        <div className="absolute inset-y-0 left-0 rounded-l-md bg-canvas/80" style={{ width: share(range.start) }} />
        <div className="absolute inset-y-0 right-0 rounded-r-md bg-canvas/80" style={{ left: share(range.end) }} />
        <div className="pointer-events-none absolute -inset-y-1 z-10 border-y-[3px] border-violet" style={{ left: share(range.start), right: `calc(100% - ${share(range.end)})` }} />
        <div className="pointer-events-none absolute -inset-y-2.5 z-10 w-[2px] -translate-x-px rounded-full bg-cyan shadow-[0_0_12px_#06b6d4]" style={{ left: share(time) }} aria-hidden="true" />
        {handle("start")}
        {handle("end")}
      </div>
    </div>
  );
}
