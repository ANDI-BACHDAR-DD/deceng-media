"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Segment } from "@/lib/database.types";
import { clock } from "@/lib/media/time";
import { cn } from "@/lib/utils";

interface Numbered extends Segment {
  index: number;
}

/** Sentences that belong together, each with its place in the whole list. */
function group(segments: readonly Segment[]): Numbered[][] {
  const out: Numbered[][] = [];
  segments.forEach((segment, index) => {
    const open = out.at(-1);
    const last = open?.at(-1);
    const letters = open?.reduce((sum, one) => sum + one.text.length, 0) ?? 0;
    if (open && last && segment.start - last.end < 1.6 && letters < 420) open.push({ ...segment, index });
    else out.push([{ ...segment, index }]);
  });
  return out;
}

export function currentIndex(segments: readonly Segment[], time: number): number {
  let [low, high] = [0, segments.length - 1];
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (segments[middle]!.start <= time + 0.05) low = middle;
    else high = middle - 1;
  }
  return segments.length > 0 && segments[low]!.start <= time + 0.05 ? low : -1;
}

/** The words, as a text to read. Every sentence is a way back to its moment in the recording. */
export function Script({ segments, time, playing, writing, editing, onSeek, onCorrect }: { segments: readonly Segment[]; time: number | null; playing: boolean; writing: boolean; editing: boolean; onSeek: ((time: number) => void) | null; onCorrect: (index: number, text: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const parts = useMemo(() => group(segments), [segments]);
  const now = time === null ? -1 : currentIndex(segments, time);

  useEffect(() => {
    const [frame, sentence] = [box.current, box.current?.querySelector<HTMLElement>(`[data-index="${now}"]`)];
    if (!playing || !frame || !sentence) return;
    const [top, height] = [sentence.offsetTop, frame.clientHeight];
    // Only when the sentence is about to leave the frame, so that the text doesn't move under somebody who reads along.
    if (top < frame.scrollTop + 24 || top > frame.scrollTop + height * 0.72) frame.scrollTo({ top: top - height * 0.28, behavior: "smooth" });
  }, [now, playing]);
  useEffect(() => {
    // While it is written, the newest line stays in view, unless somebody has gone back up to read.
    const frame = box.current;
    if (writing && frame && frame.scrollHeight - frame.scrollTop - frame.clientHeight < 220) frame.scrollTo({ top: frame.scrollHeight });
  }, [writing, segments.length]);

  if (editing) {
    return (
      <div ref={box} className="relative max-h-[58dvh] min-h-40 space-y-1 overflow-y-auto p-3 sm:p-4">
        {segments.map((segment, index) => (
          <label key={`${segment.start}-${index}`} className="flex gap-3 rounded-lg px-2 py-1 focus-within:bg-track">
            <span className="w-14 shrink-0 pt-1.5 font-mono text-[12.5px] text-faint tabular-nums">{clock(segment.start)}</span>
            <textarea defaultValue={segment.text} rows={Math.max(1, Math.ceil(segment.text.length / 64))} aria-label={`Words at ${clock(segment.start)}`} onBlur={(event) => onCorrect(index, event.target.value)} className="field-sizing-content w-full resize-none rounded-md bg-transparent px-1 py-1 text-base leading-relaxed outline-none" />
          </label>
        ))}
      </div>
    );
  }
  return (
    <div ref={box} className="relative max-h-[58dvh] min-h-40 space-y-6 overflow-y-auto p-5 sm:p-7" aria-live={writing ? "polite" : undefined}>
      {parts.map((part) => (
        <div key={part[0]!.index} className="grid gap-x-5 gap-y-1 sm:grid-cols-[64px_minmax(0,1fr)]">
          {onSeek ? <button type="button" onClick={() => onSeek(part[0]!.start)} aria-label={`Play from ${clock(part[0]!.start)}`} className="h-7 justify-self-start rounded-md font-mono text-[13px] text-violet-ink tabular-nums underline-offset-4 hover:underline">{clock(part[0]!.start)}</button> : <span className="pt-1 font-mono text-[13px] text-faint tabular-nums">{clock(part[0]!.start)}</span>}
          <p className="max-w-[68ch] text-[17px] leading-[1.75]">
            {part.map(({ index, start, text }) => {
              const look = cn("box-decoration-clone rounded-[5px] py-[3px] transition-colors duration-150", index === now ? "bg-violet/28 text-ink" : now >= 0 && index > now ? "text-muted" : "text-ink", onSeek && "cursor-pointer hover:bg-violet/15");
              return onSeek ? <span key={index}><span data-index={index} role="button" tabIndex={0} aria-current={index === now ? "true" : undefined} onClick={() => getSelection()?.isCollapsed !== false && onSeek(start)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSeek(start); } }} className={look}>{text}</span> </span> : <span key={index} className={look}>{text} </span>;
            })}
          </p>
        </div>
      ))}
      {writing ? <p className="flex items-center gap-1.5 text-muted" role="status"><span className="sr-only">Listening</span>{[0, 1, 2, 3, 4].map((bar) => <span key={bar} aria-hidden="true" className="h-4 w-[3px] animate-[level_900ms_ease-in-out_infinite] rounded-full bg-violet" style={{ animationDelay: `${bar * 110}ms` }} />)}</p> : null}
    </div>
  );
}
