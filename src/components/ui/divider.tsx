"use client";

import { MoveHorizontal } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

/** The place of a divider between two pictures, in percent of the width of the box around it. */
export function useDivider(): { box: RefObject<HTMLDivElement | null>; split: number; setSplit: (to: number | ((now: number) => number)) => void } {
  const box = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(50);
  return { box, split, setSplit };
}

const TAG = "pointer-events-none absolute top-3 rounded-full bg-black/70 px-3 py-1 text-xs font-semibold text-white";

export function Divider({ box, split, setSplit }: ReturnType<typeof useDivider>) {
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
  return (
    <>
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
  );
}
