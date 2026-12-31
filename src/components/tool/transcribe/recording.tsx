"use client";

import { AudioLines } from "lucide-react";
import { useEffect } from "react";
import { RoomLight } from "@/components/stage/viewer";
import { Waveform } from "@/components/stage/waveform";
import type { Media } from "@/hooks/use-media";
import type { Segment } from "@/lib/database.types";
import type { TrayFile } from "@/stores/tray";
import { Transport } from "../transport";
import { Unseen } from "../unseen";
import { currentIndex } from "./script";

const SPEEDS = [1, 1.25, 1.5, 2, 0.75] as const;

/** The recording itself: a screen with captions for a video, a wide strip for sound. */
export function Recording({ entry, url, media, segments, speed, onSpeed }: { entry: TrayFile; url: string | null; media: Media<HTMLVideoElement>; segments: readonly Segment[]; speed: number; onSpeed: (speed: number) => void }) {
  const { element, time, seek } = media;
  useEffect(() => {
    if (element) element.playbackRate = speed;
  }, [element, speed]);
  if (entry.probe?.playable === false) return <Unseen />;
  const sound = entry.kind === "audio";
  const duration = entry.probe?.duration || media.duration;
  const share = duration > 0 ? Math.min(1, time / duration) : 0;
  const now = currentIndex(segments, time);
  const said = segments[now];
  const peaks = entry.probe?.peaks;
  return (
    <div>
      <div className={sound ? "relative" : "screen"}>
        <RoomLight color={sound ? "#06b6d4" : null} source={element} time={time} />
        <div className={`relative overflow-hidden rounded-2xl shadow-[var(--screen-shadow),0_0_0_1px_rgb(255_255_255/0.14)] ${sound ? "h-[132px] bg-[radial-gradient(circle_at_50%_140%,#0b4a5c,#05080d_72%)]" : "aspect-video bg-black"}`}>
          {url ? <video key={url} ref={media.ref} src={url} playsInline preload="auto" onClick={media.toggle} aria-label={entry.file.name} className={sound ? "hidden" : "size-full object-contain"} /> : null}
          {sound ? (
            <button type="button" aria-label="Go to a place in the recording" onClick={(event) => { const box = event.currentTarget.getBoundingClientRect(); if (event.detail > 0) seek(((event.clientX - box.left) / box.width) * duration); }} className="absolute inset-x-5 inset-y-4">
              {peaks ? <><Waveform values={peaks} className="absolute inset-0 size-full text-white/28" /><span className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - share * 100}% 0 0)` }}><Waveform values={peaks} className="size-full text-cyan" /></span></> : <AudioLines className="mx-auto size-10 text-white/40" strokeWidth={1.25} aria-hidden="true" />}
            </button>
          ) : said && time <= said.end + 0.4 ? <p className="pointer-events-none absolute inset-x-[6%] bottom-[6%] text-center text-[clamp(12px,1.5vw,17px)] leading-snug font-semibold text-white"><span className="box-decoration-clone rounded-md bg-black/75 px-2.5 py-1">{said.text}</span></p> : null}
        </div>
      </div>
      <Transport time={time} duration={duration} playing={media.playing} onToggle={media.toggle} onSeek={seek}>
        <button type="button" onClick={() => onSpeed(SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]!)} aria-label={`Speed ${speed} times. Change it`} className="h-9 w-14 shrink-0 rounded-lg bg-track font-mono text-[13px] tabular-nums transition-colors hover:bg-raised-2">{speed}×</button>
      </Transport>
    </div>
  );
}
