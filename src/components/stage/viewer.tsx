"use client";

import { AudioLines, FileVideo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { TrayFile } from "@/stores/tray";
import { SAMPLES, Scene } from "./scenes";
import type { Deck } from "./use-deck";
import { Waveform } from "./waveform";

/**
 * The room behind the screen, lit by what the screen shows. For a drawing or a sound it is one color. For a real video or photo it
 * is the picture itself, painted on a canvas of a few pixels and blurred until only its light is left. It lies behind everything up to
 * the next element with "isolate", so that it never falls on text.
 */
export function RoomLight({ color, source, time }: { color: string | null; source: HTMLVideoElement | HTMLImageElement | null; time: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (color || !source) return;
    const paint = () => {
      try {
        canvas.current?.getContext("2d")?.drawImage(source, 0, 0, 16, 9);
      } catch {
        // Nothing to paint yet. One of the events below will come.
      }
    };
    paint();
    // A video that stands still gives no other sign that its picture has arrived.
    const signs = ["loadeddata", "seeked"] as const;
    signs.forEach((sign) => source.addEventListener(sign, paint));
    return () => signs.forEach((sign) => source.removeEventListener(sign, paint));
  }, [color, source, time]);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute -inset-x-[16%] -inset-y-[20%] -z-10 opacity-(--bloom)">
      {color ? <div className="size-full transition-colors duration-700" style={{ backgroundColor: color, maskImage: "radial-gradient(closest-side, #000 10%, transparent)" }} /> : <canvas ref={canvas} width={16} height={9} className="size-full blur-[70px] saturate-150" />}
    </div>
  );
}

function Caption({ clip, time }: { clip: string; time: number }) {
  const words = SAMPLES.find((sample) => sample.id === clip)?.words ?? [];
  const first = words[0];
  if (!first || time < first.at - 0.3) return null;
  // Two lines of a subtitle at most: the words of the present half of the sentence.
  const said = words.filter((word) => word.at <= time).length;
  const from = said > 7 ? 7 : 0;
  return (
    <p className="absolute inset-x-0 bottom-[7%] text-center text-[clamp(11px,1.5vw,16px)] font-semibold">
      <span className="inline-block rounded-md bg-black/75 px-2.5 py-1 text-white/55">
        {words.slice(from, from === 0 ? 7 : undefined).map((word) => <span key={word.at} className={cn("transition-colors duration-100", word.at <= time && "text-white")}>{word.text} </span>)}
      </span>
    </p>
  );
}

/** One file in the player that suits it. Its address in memory is made when it comes on screen, and dies when it leaves. */
function Player({ entry, share, attach, onSource }: { entry: TrayFile; share: number; attach: Deck["attach"]; onSource: (element: HTMLVideoElement | HTMLImageElement | null) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const made = URL.createObjectURL(entry.file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [entry.file]);
  const video = useCallback((element: HTMLVideoElement | null) => {
    attach(element);
    onSource(element);
  }, [attach, onSource]);
  if (!url) return null;
  if (entry.kind === "video") return <video ref={video} src={url} playsInline className="size-full object-contain" aria-label={entry.file.name} />;
  // A blob from this tab: there is nothing for an image service to do.
  // eslint-disable-next-line @next/next/no-img-element
  if (entry.kind === "image") return <img src={url} alt={entry.file.name} className="size-full object-contain" onLoad={(event) => onSource(event.currentTarget)} />;
  return (
    <div className="grid size-full place-items-center bg-[radial-gradient(circle_at_50%_120%,#0b4a5c,#05080d_70%)] px-[8%]">
      <audio ref={attach} src={url} aria-label={entry.file.name} />
      {entry.probe?.peaks ? (
        <div className="relative h-[46%] w-full">
          <Waveform values={entry.probe.peaks} className="absolute inset-0 size-full text-white/25" />
          <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - share * 100}% 0 0)` }}><Waveform values={entry.probe.peaks} className="size-full text-cyan" /></div>
        </div>
      ) : <AudioLines className="size-16 text-cyan" strokeWidth={1.25} aria-hidden="true" />}
    </div>
  );
}

export function Viewer({ deck, entry, children }: { deck: Deck; entry: TrayFile | null; children?: ReactNode }) {
  const { clip, time, attach } = deck;
  const [source, setSource] = useState<HTMLVideoElement | HTMLImageElement | null>(null);
  const sample = entry ? null : SAMPLES.find((one) => one.id === clip?.id);
  const color = sample ? sample.glow(time) : entry?.kind === "audio" ? "#06b6d4" : entry?.probe?.playable === false ? "#5b6178" : null;

  return (
    <div className="relative">
      <RoomLight color={color} source={source} time={time} />
      <div className="relative aspect-video overflow-hidden rounded-2xl bg-black shadow-[var(--screen-shadow),0_0_0_1px_rgb(255_255_255/0.14)]">
        {sample ? (
          <>
            <Scene id={sample.id} time={time} className="size-full" />
            <Caption clip={sample.id} time={time} />
          </>
        ) : entry && entry.probe?.playable !== false ? (
          <Player key={entry.id} entry={entry} share={clip?.duration ? time / clip.duration : 0} attach={attach} onSource={setSource} />
        ) : entry ? (
          <div className="grid size-full place-items-center px-6 text-center text-white">
            <div>
              <FileVideo2 className="mx-auto size-10 text-white/60" strokeWidth={1.5} aria-hidden="true" />
              <p className="mt-3 font-semibold">This browser can&apos;t play this format</p>
              <p className="mt-1 text-sm text-white/65">The file stays in your tray for the video tools.</p>
            </div>
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}
