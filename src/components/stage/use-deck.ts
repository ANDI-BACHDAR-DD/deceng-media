"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { at, shareOf, type Placed } from "@/lib/media/timeline";

export interface Deck {
  clip: Placed | null;
  /** Seconds into the clip. */
  time: number;
  playing: boolean;
  /** Where the playhead stands, as a share of the timeline. */
  share: number;
  /** The player of the clip, when it has one. Drawings and photos run on the clock instead. */
  attach: (element: HTMLMediaElement | null) => void;
  seek: (share: number) => void;
  open: (id: string) => void;
  step: (seconds: number) => void;
  toggle: () => void;
  play: () => void;
  pause: () => void;
}

/** One playhead over several clips, each of which may be a video, a sound, a photo or a drawing. */
export function useDeck(placed: readonly Placed[]): Deck {
  const [spot, setSpot] = useState<{ id: string | null; time: number }>({ id: null, time: 0 });
  const [playing, setPlaying] = useState(false);
  const player = useRef<HTMLMediaElement | null>(null);
  const clip = placed.find((one) => one.id === spot.id) ?? placed[0] ?? null;
  const time = clip && clip.id === spot.id ? Math.min(spot.time, clip.duration) : 0;
  // What the animation loop and the player need to know without being started again for every frame.
  const now = useRef({ clip, time, playing, placed });
  useEffect(() => {
    now.current = { clip, time, playing, placed };
  });

  const go = useCallback((id: string, seconds: number) => {
    const { clip: before, placed: all } = now.current;
    // The loop may run once more before the screen is drawn again, so it has to know at once.
    if (before?.id === id) {
      if (player.current) player.current.currentTime = seconds;
    } else player.current = null;
    now.current = { ...now.current, clip: all.find((one) => one.id === id) ?? before, time: seconds };
    setSpot({ id, time: seconds });
  }, []);
  const pause = useCallback(() => {
    now.current.playing = false;
    setPlaying(false);
    player.current?.pause();
  }, []);

  const attach = useCallback((element: HTMLMediaElement | null) => {
    player.current = element;
    if (!element) return;
    const start = () => {
      element.currentTime = now.current.time;
      if (now.current.playing) element.play().catch(() => setPlaying(false));
    };
    if (element.readyState >= 1) start();
    else element.addEventListener("loadedmetadata", start, { once: true });
  }, []);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const tick = (moment: number) => {
      const { clip: current, placed: all } = now.current;
      if (!now.current.playing) return;
      const element = player.current;
      const passed = Math.min(0.1, (moment - last) / 1000);
      last = moment;
      if (!current) return setPlaying(false);
      const next = element ? element.currentTime : now.current.time + passed;
      if (element ? element.ended : next >= current.duration) {
        const following = all[all.findIndex((one) => one.id === current.id) + 1];
        if (!following) {
          setSpot({ id: current.id, time: current.duration });
          return setPlaying(false);
        }
        go(following.id, 0);
      } else {
        now.current.time = next;
        setSpot({ id: current.id, time: next });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, go]);

  const play = useCallback(() => {
    const { clip: current, placed: all, time: moment } = now.current;
    if (!current) return;
    // At the very end, play means once more.
    if (current.id === all.at(-1)?.id && moment >= current.duration - 0.05) {
      const first = all[0]!;
      go(first.id, 0);
      if (first.id === current.id) player.current?.play().catch(() => setPlaying(false));
    } else player.current?.play().catch(() => setPlaying(false));
    now.current.playing = true;
    setPlaying(true);
  }, [go]);

  return {
    clip,
    time,
    playing,
    share: clip ? shareOf(clip, time) : 0,
    attach,
    play,
    pause,
    toggle: () => (playing ? pause() : play()),
    seek: (share) => {
      const found = at(placed, share);
      if (found) go(found.clip.id, found.time);
    },
    open: (id) => go(id, 0),
    step: (seconds) => clip && go(clip.id, Math.min(clip.duration, Math.max(0, time + seconds))),
  };
}
