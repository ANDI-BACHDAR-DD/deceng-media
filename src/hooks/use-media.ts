"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface Media<T extends HTMLMediaElement> {
  ref: (element: T | null) => void;
  element: T | null;
  time: number;
  playing: boolean;
  duration: number;
  seek: (time: number) => void;
  toggle: () => void;
  pause: () => void;
}

/** A player that reports its position on every frame of the screen, and not four times a second as the browser does by itself. */
export function useMedia<T extends HTMLMediaElement>(): Media<T> {
  const [element, setElement] = useState<T | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const holder = useRef<T | null>(null);
  const ref = useCallback((next: T | null) => {
    holder.current = next;
    setElement(next);
  }, []);

  useEffect(() => {
    if (!element) return;
    let frame = 0;
    const follow = () => {
      setTime(element.currentTime);
      frame = requestAnimationFrame(follow);
    };
    const on = () => {
      setPlaying(true);
      cancelAnimationFrame(frame);
      follow();
    };
    const off = () => {
      setPlaying(false);
      cancelAnimationFrame(frame);
      setTime(element.currentTime);
    };
    const moved = () => setTime(element.currentTime);
    const known = () => setDuration(Number.isFinite(element.duration) ? element.duration : 0);
    const pairs: [string, () => void][] = [["play", on], ["pause", off], ["ended", off], ["seeked", moved], ["loadedmetadata", known], ["durationchange", known]];
    pairs.forEach(([name, listener]) => element.addEventListener(name, listener));
    known();
    if (!element.paused) on();
    return () => {
      cancelAnimationFrame(frame);
      pairs.forEach(([name, listener]) => element.removeEventListener(name, listener));
      setPlaying(false);
    };
  }, [element]);

  const seek = useCallback((next: number) => {
    if (holder.current) holder.current.currentTime = Math.max(0, next);
    setTime(Math.max(0, next));
  }, []);
  const pause = useCallback(() => holder.current?.pause(), []);
  const toggle = useCallback(() => {
    const now = holder.current;
    if (!now) return;
    if (now.paused) now.play().catch(() => undefined);
    else now.pause();
  }, []);
  return { ref, element, time, playing, duration, seek, toggle, pause };
}
