"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { RoomLight } from "@/components/stage/viewer";
import { Divider, useDivider } from "@/components/ui/divider";
import { useBlobUrl } from "@/hooks/use-blob-url";
import { paint, type Look } from "@/lib/photo/compose";
import { hold, SHAPES, zoomed, type Frame, type Size } from "@/lib/photo/frame";
import { cn } from "@/lib/utils";

/** A table for one photo: always the same height, so that nothing jumps while the shape of the photo changes. */
const TABLE = "relative grid h-[46dvh] min-h-[320px] place-items-center sm:h-[56dvh]";

/** Where the largest picture of a shape fits on the table. */
function useFit(ratio: number): [(element: HTMLDivElement | null) => void, Size] {
  const [table, setTable] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState<Size>({ width: 0, height: 0 });
  useEffect(() => {
    if (!table) return;
    const watch = new ResizeObserver(([entry]) => entry && setRoom({ width: entry.contentRect.width, height: entry.contentRect.height }));
    watch.observe(table);
    return () => watch.disconnect();
  }, [table]);
  const height = Math.min(room.height, room.width / ratio);
  return [setTable, { width: height * ratio, height }];
}

export function Untouched({ file, name, busy }: { file: File; name: string; busy: boolean }) {
  const url = useBlobUrl(file);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  return (
    <div className={TABLE}>
      <RoomLight color={null} source={image} time={0} />
      {url ? (
        <div className="relative max-h-full min-h-0 overflow-hidden rounded-xl shadow-[var(--screen-shadow)]">
          {/* eslint-disable-next-line @next/next/no-img-element -- a file from this device, which no server can make smaller */}
          <img ref={setImage} src={url} alt={name} className={cn("max-h-[46dvh] min-h-24 max-w-full object-contain transition-[filter] duration-500 sm:max-h-[56dvh]", busy && "brightness-[0.6]")} />
          {busy ? <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1/3 animate-[scan_2.2s_ease-in-out_infinite] border-b-2 border-violet bg-gradient-to-t from-violet/35 to-transparent" /> : null}
        </div>
      ) : null}
    </div>
  );
}

/** The new photo, and the old one behind a divider. */
export function BeforeAfter({ file, look }: { file: File; look: Look }) {
  const url = useBlobUrl(file);
  const canvas = useRef<HTMLCanvasElement>(null);
  const divider = useDivider();
  const { width, height } = look.cutout;
  const [table, size] = useFit(width / height);
  useEffect(() => {
    const surface = canvas.current;
    const context = surface?.getContext("2d");
    if (!surface || !context || size.width === 0) return;
    const sharp = Math.min(width, Math.round(size.width * Math.min(2, devicePixelRatio)));
    [surface.width, surface.height] = [sharp, Math.round((sharp * height) / width)];
    paint(context, look, surface);
  }, [look, size.width, width, height]);
  return (
    <div ref={table} className={TABLE}>
      <RoomLight color={look.background ?? "#8b5cf6"} source={null} time={0} />
      <div ref={divider.box} className={cn("relative overflow-hidden rounded-xl shadow-[var(--screen-shadow)]", !look.background && "checker")} style={size}>
        <canvas ref={canvas} className="absolute inset-0 size-full" role="img" aria-label="Your photo with the new background" />
        {/* eslint-disable-next-line @next/next/no-img-element -- a file from this device */}
        {url ? <img src={url} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full" style={{ clipPath: `inset(0 ${100 - divider.split}% 0 0)` }} /> : null}
        <Divider {...divider} />
      </div>
    </div>
  );
}

/** A print to push around: the photo moves under the finger, and the edges of the paper stay. */
export function Print({ look, onFrame }: { look: Look; onFrame: (frame: Frame) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const ratio = SHAPES[look.shape].ratio ?? look.frame.width / look.frame.height;
  const [table, room] = useFit(ratio);
  // The white edge of a print is part of the picture on the table.
  const size = { width: Math.max(0, room.width - 28 * ratio), height: Math.max(0, room.height - 28) };
  const { cutout, frame } = look;
  useEffect(() => {
    const surface = canvas.current;
    const context = surface?.getContext("2d");
    if (!surface || !context || size.width === 0) return;
    const sharp = Math.min(2, devicePixelRatio);
    [surface.width, surface.height] = [Math.round(size.width * sharp), Math.round(size.height * sharp)];
    paint(context, look, surface);
  }, [look, size.width, size.height]);

  const spread = () => {
    const [one, two] = [...fingers.current.values()];
    return one && two ? Math.hypot(one.x - two.x, one.y - two.y) : 0;
  };
  const move = (event: PointerEvent) => {
    const before = fingers.current.get(event.pointerId);
    if (!before) return;
    const wide = spread();
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.current.size > 1) {
      if (wide > 0) onFrame(zoomed(frame, spread() / wide, cutout, ratio));
      return;
    }
    const scale = frame.width / size.width;
    onFrame(hold({ ...frame, x: frame.x - (event.clientX - before.x) * scale, y: frame.y - (event.clientY - before.y) * scale }, cutout, ratio));
  };
  const lift = (event: PointerEvent) => fingers.current.delete(event.pointerId);
  const press = (event: KeyboardEvent) => {
    const step = frame.height * (event.shiftKey ? 0.05 : 0.01);
    const [dx, dy] = ({ ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, [number, number]>)[event.key] ?? [0, 0];
    const zoom = event.key === "+" || event.key === "=" ? 1.04 : event.key === "-" ? 1 / 1.04 : 0;
    if (dx === 0 && dy === 0 && zoom === 0) return;
    event.preventDefault();
    onFrame(zoom ? zoomed(frame, zoom, cutout, ratio) : hold({ ...frame, x: frame.x + dx * step, y: frame.y + dy * step }, cutout, ratio));
  };
  return (
    <div ref={table} className={TABLE}>
      <RoomLight color={look.background ?? "#8b5cf6"} source={null} time={0} />
      <div className="rounded-[3px] bg-white p-3.5 shadow-[0_30px_60px_-18px_rgb(0_0_0/0.65),0_0_0_1px_rgb(0_0_0/0.08)]">
        <canvas
          ref={canvas} role="application" tabIndex={0} aria-label="Your photo in its frame. Drag it, or use the arrow keys. Plus and minus change the size."
          onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY }); }}
          onPointerMove={move} onPointerUp={lift} onPointerCancel={lift} onKeyDown={press}
          className={cn("block cursor-grab touch-none active:cursor-grabbing", !look.background && "checker")} style={size}
        />
      </div>
    </div>
  );
}
