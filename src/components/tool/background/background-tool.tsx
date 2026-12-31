"use client";

import { Check, Download, LoaderCircle, Pipette, Printer, ScanFace, Share2, Sparkles, X } from "lucide-react";
import { RadioGroup } from "radix-ui";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { SwitchField } from "@/components/ui/switch";
import { formatBytes } from "@/lib/format";
import { finish, printSheet, type Look, type Picture } from "@/lib/photo/compose";
import { cutterStatus, OUTLINE, type Cut } from "@/lib/photo/cutter";
import { centered, DPI, portrait, SHAPES, zoomed, type Frame, type Shape, type Size } from "@/lib/photo/frame";
import { baseName, canShare, safeName, save, share } from "@/lib/save";
import { cn } from "@/lib/utils";
import { useCuts, type CutState } from "@/stores/cuts";
import { useTray, type TrayFile } from "@/stores/tray";
import { Chooser, EmptyTool, NameField, ToolFrame } from "../tool-frame";
import { BeforeAfter, Print, Untouched } from "./stage";

const COLORS = [
  { value: "none", name: "Transparent", color: null },
  { value: "#DB1514", name: "Red", color: "#DB1514" },
  { value: "#0090FF", name: "Blue", color: "#0090FF" },
  { value: "#FFFFFF", name: "White", color: "#FFFFFF" },
] as const;
const LIMIT = 200_000;
const ORDER: readonly Shape[] = ["original", "2x3", "3x4", "4x6", "1x1"];

function Backgrounds({ value, onChange }: { value: string | null; onChange: (color: string | null) => void }) {
  const known = COLORS.find(({ color }) => color === value);
  const own = known ? null : value;
  const ring = "relative grid size-12 place-items-center rounded-full shadow-[inset_0_0_0_1px_rgb(128_128_128/0.45)] outline-offset-[3px] transition-[scale] hover:scale-105 data-[state=checked]:outline-2 data-[state=checked]:outline-violet";
  return (
    <div>
      <p id="background-label" className="mb-2.5 text-[13px] font-medium text-muted">Background <span className="text-ink">{known?.name ?? own?.toUpperCase()}</span></p>
      <div className="flex justify-between gap-2">
        <RadioGroup.Root aria-labelledby="background-label" value={known?.value ?? ""} onValueChange={(next) => onChange(COLORS.find((one) => one.value === next)?.color ?? null)} className="contents">
          {COLORS.map(({ value: id, name, color }) => (
            <RadioGroup.Item key={id} value={id} aria-label={name} title={name} className={cn(ring, !color && "checker")} style={color ? { backgroundColor: color } : undefined}>
              <RadioGroup.Indicator><Check className={cn("size-5", id === "#FFFFFF" || !color ? "text-black" : "text-white")} strokeWidth={3} aria-hidden="true" /></RadioGroup.Indicator>
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
        <label className={cn(ring, "cursor-pointer focus-within:outline-2 focus-within:outline-cyan", own && "outline-2 outline-violet")} style={{ background: own ?? "conic-gradient(#f43f5e,#f59e0b,#10b981,#06b6d4,#8b5cf6,#f43f5e)" }} title="Your own color">
          <Pipette className="size-5 text-white drop-shadow-[0_0_3px_rgb(0_0_0/0.8)]" aria-hidden="true" />
          <input type="color" aria-label="Your own color" value={own ?? "#8b5cf6"} onChange={(event) => onChange(event.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
        </label>
      </div>
    </div>
  );
}

function Shapes({ value, onChange }: { value: Shape; onChange: (shape: Shape) => void }) {
  return (
    <div>
      <p id="shape-label" className="mb-2 text-[13px] font-medium text-muted">Size</p>
      <RadioGroup.Root aria-labelledby="shape-label" value={value} onValueChange={(next) => onChange(next as Shape)} className="grid grid-cols-5 gap-1.5">
        {ORDER.map((shape) => {
          const { ratio, label } = SHAPES[shape];
          const tall = shape === "2x3" ? 20 : shape === "4x6" ? 32 : 28;
          return (
            <RadioGroup.Item key={shape} value={shape} className="group flex h-[74px] flex-col items-center justify-end gap-1.5 rounded-xl border border-line-strong bg-track pb-2 text-muted transition-colors hover:text-ink data-[state=checked]:border-violet data-[state=checked]:bg-violet/15 data-[state=checked]:text-ink">
              <span aria-hidden="true" className={cn("rounded-[2px] border-[1.5px] border-current", ratio === null && "border-dashed")} style={{ height: ratio === null ? 22 : tall, width: ratio === null ? 30 : tall * ratio }} />
              <span className="text-[11.5px] font-semibold whitespace-nowrap">{label}</span>
            </RadioGroup.Item>
          );
        })}
      </RadioGroup.Root>
    </div>
  );
}

function useCanWriteWebp(): boolean {
  const [can, setCan] = useState(false);
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    canvas.toBlob((blob) => setCan(blob?.type === "image/webp"), "image/webp");
  }, []);
  return can;
}

type Ready = { blob: Blob; size: Size } | { problem: string } | null;

function Studio({ entry, cut, files, onPick }: { entry: TrayFile; cut: Cut; files: readonly TrayFile[]; onPick: (id: string) => void }) {
  const photo = cut.picture;
  const [background, setBackground] = useState<string | null>("#DB1514");
  const [shape, setShape] = useState<Shape>("original");
  const [frames, setFrames] = useState<Partial<Record<Shape, Frame>>>({});
  const [wanted, setPicture] = useState<Picture>("jpg");
  const [small, setSmall] = useState(false);
  const [name, setName] = useState(`${baseName(entry.file.name)} cutout`);
  const [ready, setReady] = useState<Ready>(null);
  const [printing, setPrinting] = useState(false);
  const webp = useCanWriteWebp();
  const picture: Picture = background === null && wanted === "jpg" ? "png" : wanted;
  const { ratio, cm } = SHAPES[shape];

  const best = useMemo(() => ratio === null ? null : portrait(cut.outline, OUTLINE, OUTLINE, photo, ratio), [cut.outline, photo, ratio]);
  const whole: Frame = useMemo(() => ({ x: 0, y: 0, width: photo.width, height: photo.height }), [photo]);
  const natural = ratio === null ? whole : best ?? centered(photo, ratio);
  const frame = frames[shape] ?? natural;
  const look: Look = useMemo(() => ({ cutout: photo, background, shape, frame }), [photo, background, shape, frame]);
  const setFrame = (next: Frame) => setFrames((old) => ({ ...old, [shape]: next }));

  // The file is written a moment after the last change, so its real size stands there before anybody saves it.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      finish(look, picture, small ? LIMIT : null).then((done) => current && setReady(done)).catch((problem: unknown) => current && setReady({ problem: problem instanceof Error ? problem.message : "The picture couldn't be written." }));
    }, 220);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [look, picture, small]);

  const blob = ready && "blob" in ready ? ready.blob : null;
  const file = `${safeName(name, "photo")}.${picture}`;
  const zoom = natural.height / frame.height;
  async function print() {
    setPrinting(true);
    try {
      const { blob: made, copies } = await printSheet(look);
      save(made, `${safeName(name, "photo")} 4R ${copies}x.jpg`);
    } finally {
      setPrinting(false);
    }
  }
  return (
    <ToolFrame
      settings={
        <>
          <Backgrounds value={background} onChange={setBackground} />
          <Shapes value={shape} onChange={setShape} />
          {ratio !== null ? (
            <div>
              <label className="flex items-center gap-3"><span className="text-[13px] font-medium text-muted">Closer</span><input type="range" min={0.5} max={3} step={0.01} value={zoom} onChange={(event) => setFrame(zoomed(frame, Number(event.target.value) / zoom, photo, ratio))} className="h-9 min-w-0 flex-1 cursor-pointer accent-violet" /></label>
              <Button size="sm" variant="ghost" className="mt-1 -ml-2" disabled={!frames[shape]} onClick={() => setFrames((old) => ({ ...old, [shape]: undefined }))}><ScanFace strokeWidth={1.75} /> {best ? "Back to the face" : "Back to the middle"}</Button>
            </div>
          ) : null}
          <Segmented label="Save as" value={picture} onChange={setPicture} options={[...(background === null ? [] : [{ value: "jpg" as const, label: "JPG" }]), { value: "png" as const, label: "PNG" }, ...(webp ? [{ value: "webp" as const, label: "WebP" }] : [])]} />
          {picture === "jpg" ? <SwitchField label="Under 200 KB" hint="Many job and campus portals ask for that." checked={small} onChange={setSmall} /> : null}
          <NameField value={name} onChange={setName} ending={`.${picture}`} />
          <div>
            <p className="mb-3 min-h-5 text-[13px] text-muted" role="status">{ready && "blob" in ready ? <><span className="font-mono tabular-nums">{ready.size.width} × {ready.size.height}</span>{cm ? `, prints as ${cm[0]} × ${cm[1]} cm at ${DPI} dpi` : ""}, <span className="font-mono tabular-nums">{formatBytes(ready.blob.size)}</span></> : ready ? <span className="text-rose-ink">{ready.problem}</span> : "Writing the file"}</p>
            <div className="flex gap-2">
              <Button size="lg" variant="primary" className="flex-1" disabled={!blob} onClick={() => blob && save(blob, file)}><Download /> Save</Button>
              {blob && canShare(blob, file) ? <Button size="lg" className="flex-1" onClick={() => void share(blob, file)}><Share2 /> Share</Button> : null}
            </div>
            {cm ? <><Button className="mt-2 w-full" disabled={printing} onClick={() => void print()}>{printing ? <LoaderCircle className="animate-spin" /> : <Printer strokeWidth={1.75} />} Print sheet, 4R</Button><p className="mt-2 text-xs leading-relaxed text-faint">As many copies as fit on 10 × 15 cm photo paper, with lines to cut along. Print it at 100%.</p></> : null}
          </div>
        </>
      }
    >
      <Chooser files={files} value={entry.id} onChange={onPick} kinds={["image"]} />
      {ratio === null ? <BeforeAfter file={entry.file} look={look} /> : <Print look={look} onFrame={setFrame} />}
      <p className="mt-5 text-center text-[13px] text-muted">{ratio === null ? "Drag the divider to compare." : "Drag the photo to move it in its frame."}</p>
    </ToolFrame>
  );
}

function Before({ entry, state, files, onPick }: { entry: TrayFile; state: CutState | undefined; files: readonly TrayFile[]; onPick: (id: string) => void }) {
  const { start, cancel } = useCuts();
  const [status, setStatus] = useState<{ kept: boolean; bytes: number } | null>(null);
  useEffect(() => void cutterStatus().then(setStatus), []);
  const working = state?.status === "working" ? state : null;
  const share_ = working?.arriving ? working.arriving.done / working.arriving.total : null;
  return (
    <ToolFrame
      settings={
        working ? (
          <div className="rounded-xl bg-track p-4" role="status">
            <div className="flex items-baseline justify-between gap-3"><p className="font-semibold">{working.label}</p>{share_ === null ? <LoaderCircle className="size-5 animate-spin self-center text-violet-ink" aria-hidden="true" /> : <p className="font-mono text-lg tabular-nums">{Math.floor(share_ * 100)}%</p>}</div>
            {share_ === null ? null : <div className="mt-3 h-2 overflow-hidden rounded-full bg-raised-2"><div className="h-full rounded-full bg-violet transition-[width] duration-300" style={{ width: `${Math.max(2, share_ * 100)}%` }} /></div>}
            <div className="mt-3 flex items-center justify-between gap-3"><p className="text-[13px] text-muted">{working.arriving ? `${formatBytes(working.arriving.done)} of ${formatBytes(working.arriving.total)}. Only this once.` : "All on this device. Older ones need up to half a minute."}</p><Button size="sm" variant="ghost" onClick={() => cancel(entry.id)}><X /> Cancel</Button></div>
          </div>
        ) : (
          <>
            <div><p className="text-lg font-bold tracking-[-0.025em]">Cut out what matters</p><p className="mt-1.5 text-[14px] leading-relaxed text-muted">A person, a product, an animal. Then choose red, blue, white or nothing behind it, and a size from 2×3 to 4×6.</p></div>
            {state?.status === "failed" ? <p role="alert" className="rounded-xl bg-rose/10 p-4 text-sm leading-relaxed text-rose-ink">{state.message}</p> : null}
            <Button size="lg" variant="primary" className="w-full" onClick={() => void start(entry)}><Sparkles strokeWidth={1.75} /> Remove the background</Button>
            {status && !status.kept ? <p className="text-center text-xs leading-relaxed text-faint">The first time, this fetches the photo model: {Math.round(status.bytes / 1_000_000)} MB. After that it works offline.</p> : null}
          </>
        )
      }
    >
      <Chooser files={files} value={entry.id} onChange={onPick} kinds={["image"]} />
      <Untouched file={entry.file} name={entry.file.name} busy={working !== null} />
    </ToolFrame>
  );
}

export default function BackgroundTool() {
  const files = useTray((state) => state.files).filter((entry) => entry.kind === "image");
  const add = useTray((state) => state.add);
  const all = useCuts((state) => state.all);
  const [picked, setPicked] = useState<string | null>(null);
  const entry = files.find((file) => file.id === picked) ?? files.at(-1);
  if (!entry) {
    const example = async () => {
      const blob = await (await fetch("/example/coffee.jpg")).blob();
      await add([new File([blob], "Example coffee.jpg", { type: "image/jpeg" })]);
    };
    return <EmptyTool slug="background-remover"><Button variant="ghost" className="mt-2" onClick={() => void example()}>Try it with an example</Button></EmptyTool>;
  }
  const state = all[entry.id];
  return state?.status === "done" ? <Studio key={entry.id} entry={entry} cut={state.cut} files={files} onPick={setPicked} /> : <Before key={entry.id} entry={entry} state={state} files={files} onPick={setPicked} />;
}
