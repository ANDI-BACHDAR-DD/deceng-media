"use client";

import { useEffect, useRef, useState } from "react";
import type { Session, Source } from "@/lib/recorder/session";

/** The last seconds of what is heard, drawn from right to left like on a tape. */
export function Tape({ session, source, live, className }: { session: Session; source: Source; live: boolean; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const heard = useRef<number[]>([]);
  useEffect(() => {
    const surface = canvas.current;
    const context = surface?.getContext("2d");
    if (!surface || !context) return;
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 45) return;
      last = now;
      const ratio = Math.min(2, devicePixelRatio);
      const [width, height] = [surface.clientWidth * ratio, surface.clientHeight * ratio];
      if (surface.width !== width || surface.height !== height) [surface.width, surface.height] = [width, height];
      const step = 6 * ratio;
      if (live) heard.current = [...heard.current.slice(-Math.ceil(width / step)), session.level(source)];
      context.clearRect(0, 0, width, height);
      context.fillStyle = getComputedStyle(surface).color;
      heard.current.forEach((value, index) => {
        const tall = Math.max(3 * ratio, value ** 1.4 * height);
        const x = width - (heard.current.length - index) * step;
        context.globalAlpha = 0.35 + 0.65 * Math.min(1, Math.max(0, x / (width * 0.4)));
        context.beginPath();
        context.roundRect(x, (height - tall) / 2, 3 * ratio, tall, 1.5 * ratio);
        context.fill();
      });
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [session, source, live]);
  return <canvas ref={canvas} className={className} aria-hidden="true" />;
}

/** Says so when a microphone has been silent for a while. Finding out after an hour would be worse. */
export function useSilence(session: Session | null, watching: boolean): boolean {
  const [silent, setSilent] = useState(false);
  useEffect(() => {
    setSilent(false);
    if (!session || !watching || !session.sources.includes("microphone")) return;
    let quiet = 0;
    const timer = setInterval(() => {
      quiet = session.level("microphone") < 0.06 ? quiet + 1 : 0;
      setSilent(quiet >= 25);
    }, 200);
    return () => clearInterval(timer);
  }, [session, watching]);
  return silent;
}

export function useElapsed(session: Session | null): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!session) return setSeconds(0);
    const tick = () => setSeconds(session.watch.seconds);
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [session]);
  return seconds;
}
