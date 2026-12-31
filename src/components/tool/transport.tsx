"use client";

import { Pause, Play } from "lucide-react";
import type { ReactNode } from "react";
import { clock, timecode } from "@/lib/media/time";

export function Transport({ time, duration, playing, onToggle, onSeek, children }: { time: number; duration: number; playing: boolean; onToggle: () => void; onSeek: (time: number) => void; children?: ReactNode }) {
  return (
    <div className="mt-4 flex items-center gap-3 sm:gap-4">
      <button type="button" onClick={onToggle} aria-label={playing ? "Pause" : "Play"} className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-canvas transition-[scale] active:scale-95">{playing ? <Pause className="size-[18px]" fill="currentColor" strokeWidth={0} /> : <Play className="size-[18px] translate-x-px" fill="currentColor" strokeWidth={0} />}</button>
      <input type="range" aria-label="Position" aria-valuetext={clock(time)} min={0} max={Math.max(0.01, duration)} step={0.01} value={Math.min(time, duration)} onChange={(event) => onSeek(Number(event.target.value))} className="h-9 min-w-0 flex-1 cursor-pointer accent-cyan" />
      <p className="shrink-0 font-mono text-[13px] tabular-nums">{timecode(time)}<span className="hidden text-faint sm:inline"> / {clock(duration)}</span></p>
      {children}
    </div>
  );
}
