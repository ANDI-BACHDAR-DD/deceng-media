"use client";

import { useEffect, useRef } from "react";
import { RoomLight } from "@/components/stage/viewer";
import { Divider, useDivider } from "@/components/ui/divider";
import { useBlobUrl } from "@/hooks/use-blob-url";
import { useMedia } from "@/hooks/use-media";
import { Transport } from "../transport";

/** One video, or two on top of each other with a divider to drag. Both run on the clock of the new one. */
export function Compare({ before, after }: { before: File | null; after: Blob | null }) {
  const [oldUrl, newUrl] = [useBlobUrl(before), useBlobUrl(after)];
  const main = useMedia<HTMLVideoElement>();
  const under = useRef<HTMLVideoElement>(null);
  const divider = useDivider();
  const { box, split } = divider;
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
            <Divider {...divider} />
          </>
        ) : null}
      </div>
      </div>
      <Transport time={time} duration={main.duration} playing={playing} onToggle={main.toggle} onSeek={main.seek} />
    </div>
  );
}
