"use client";

import { MoveHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { RoomLight } from "@/components/stage/viewer";
import { useBlobUrl } from "@/hooks/use-blob-url";
import { useMedia } from "@/hooks/use-media";
import { Transport } from "../transport";

const TAG = "pointer-events-none absolute top-3 rounded-full bg-black/70 px-3 py-1 text-xs font-semibold text-white";

/** One video, or two on top of each other with a divider to drag. Both run on the clock of the new one. */
export function Compare({ before, after }: { before: File | null; after: Blob | null }) {
  const [oldUrl, newUrl] = [useBlobUrl(before), useBlobUrl(after)];
  const main = useMedia<HTMLVideoElement>();
  const under = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(50);
  const both = after !== null && before !== null;
  const { element, time, playing } = main;

  // The old picture follows the new one. Small differences are left alone: every correction costs a visible jump.
  useEffect(() => {
    const old = under.current;
    if (!both || !old || !element) return;
    if (Math.abs(old.currentTime - element.currentTime) > (playing ? 0.15 : 0.01)) old.currentTime = element.currentTime;
    if (playing && old.paused) old.play().catch(() => undefined);
    if (!playing && !old.paused) old.pause();
  }, [both, element, time, playing]);

  const drag = (event: PointerEvent) => {
    const area = box.current?.getBoundingClientRect();
    if (area) setSplit(Math.min(100, Math.max(0, ((event.clientX - area.left) / area.width) * 100)));
  };
  const press = (event: KeyboardEvent) => {
    const by = { ArrowLeft: -4, ArrowRight: 4 }[event.key];
    if (!by) return;
    event.preventDefault();
    setSplit((now) => Math.min(100, Math.max(0, now + by)));
  };
  const url = after ? newUrl : oldUrl;
  return (
    <div>
      <div className="screen">
      <RoomLight color={null} source={element} time={time} />
      <div ref={box} className="relative aspect-video overflow-hidden rounded-2xl bg-black shadow-[var(--screen-shadow),0_0_0_1px_rgb(255_255_255/0.14)]">
        {url ? <video key={url} ref={main.ref} src={url} playsInline preload="auto" className="size-full object-contain" onClick={main.toggle} aria-label={after ? "The compressed video" : "Your video"} /> : null}
        {both && oldUrl ? (
          <>
            <video key={oldUrl} ref={under} src={oldUrl} muted playsInline preload="auto" aria-hidden="true" className="pointer-events-none absolute inset-0 size-full object-contain" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
            <span className={`${TAG} left-3`}>Before</span>
            <span className={`${TAG} right-3`}>After</span>
            <div
              role="slider" tabIndex={0} aria-label="Divider between before and after" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(split)} onKeyDown={press}
              onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
              onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && drag(event)}
              className="absolute inset-y-0 w-11 -translate-x-1/2 cursor-ew-resize touch-none" style={{ left: `${split}%` }}
            >
              <span className="absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-white shadow-[0_0_10px_rgb(0_0_0/0.6)]" />
              <span className="absolute top-1/2 left-1/2 grid size-10 -translate-1/2 place-items-center rounded-full bg-white text-black shadow-float"><MoveHorizontal className="size-[18px]" aria-hidden="true" /></span>
            </div>
          </>
        ) : null}
      </div>
      </div>
      <Transport time={time} duration={main.duration} playing={playing} onToggle={main.toggle} onSeek={main.seek} />
    </div>
  );
}
