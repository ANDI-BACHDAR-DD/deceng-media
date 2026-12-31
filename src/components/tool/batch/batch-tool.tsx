"use client";

import { zipSync, type Zippable } from "fflate";
import { ArrowRight, Camera, Check, Clock, Download, FileArchive, ImageOff, LoaderCircle, MapPin, MapPinOff, Plus, Share2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { RoomLight } from "@/components/stage/viewer";
import { FilePicker } from "@/components/tray/file-picker";
import { Button } from "@/components/ui/button";
import { Divider, useDivider } from "@/components/ui/divider";
import { Segmented } from "@/components/ui/segmented";
import { useBlobUrl } from "@/hooks/use-blob-url";
import { formatBytes, plural } from "@/lib/format";
import { distinct, MOST_PHOTOS, type BatchFormat, type BatchOptions } from "@/lib/photo/batch";
import { Converter, type Converted } from "@/lib/photo/converter";
import { NO_TRACES, readTraces, type Traces } from "@/lib/photo/exif";
import { baseName, safeName, save } from "@/lib/save";
import { cn } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { useTray, type TrayFile } from "@/stores/tray";
import { EmptyTool, ToolFrame } from "../tool-frame";

const FORMATS = [{ value: "webp", label: "WebP" }, { value: "avif", label: "AVIF" }, { value: "jpg", label: "JPG" }, { value: "png", label: "PNG" }] as const;
const ABOUT: Record<BatchFormat, string> = {
  webp: "Light, and every browser and online shop of today takes it.",
  avif: "The lightest. Takes longer to write, and older programs can't open it.",
  jpg: "Opens everywhere. Transparent parts become white.",
  png: "Keeps every point and transparency, and grows large with photos.",
};
const WIDTHS = [{ value: "all", label: "As it is" }, { value: "1920", label: "1920" }, { value: "1200", label: "1200" }, { value: "800", label: "800" }] as const;

type Outcome = { done: Converted } | { failed: string };

/** Notes in the photos, looked up once for each. A camera writes them into the first part of a file, except in AVIF. */
function useTraces(files: readonly TrayFile[]): Record<string, Traces> {
  const [found, setFound] = useState<Record<string, Traces>>({});
  const asked = useRef(new Set<string>());
  useEffect(() => {
    for (const { id, file } of files) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      void file.arrayBuffer().then((data) => readTraces(new Uint8Array(data))).catch(() => NO_TRACES).then((traces) => setFound((old) => ({ ...old, [id]: traces })));
    }
  }, [files]);
  return found;
}

const degree = (value: number, plus: string, minus: string) => `${Math.abs(value).toFixed(4)}° ${value < 0 ? minus : plus}`;

function Preview({ entry, made, busy }: { entry: TrayFile; made: Converted | null; busy: boolean }) {
  const [oldUrl, newUrl] = [useBlobUrl(entry.file), useBlobUrl(made?.blob ?? null)];
  const divider = useDivider();
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const { width = 4, height = 3 } = entry.probe && entry.probe.width > 0 ? entry.probe : {};
  return (
    <div className="screen">
      <RoomLight color={null} source={image} time={0} />
      <div className="relative grid aspect-video place-items-center overflow-hidden rounded-2xl bg-black shadow-[var(--screen-shadow),0_0_0_1px_rgb(255_255_255/0.14)]">
        <div ref={divider.box} className="relative h-full max-w-full" style={{ aspectRatio: `${width} / ${height}` }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a file from this device */}
          {oldUrl ? <img ref={setImage} src={oldUrl} alt={entry.file.name} draggable={false} className="absolute inset-0 size-full object-contain" /> : null}
          {newUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- a file from this device */}
              <img src={newUrl} alt="" draggable={false} className="checker absolute inset-0 size-full object-contain" style={{ clipPath: `inset(0 0 0 ${divider.split}%)` }} />
              <Divider {...divider} />
            </>
          ) : null}
        </div>
        {busy ? <LoaderCircle className="absolute right-4 bottom-4 size-6 animate-spin text-white drop-shadow-[0_0_4px_#000]" aria-label="Making a preview" /> : null}
      </div>
    </div>
  );
}

function Notes({ traces }: { traces: Traces }) {
  const { place, camera, taken } = traces;
  if (!place && !camera && !taken) return <p className="text-[13px] text-muted">This photo says nothing about where, when or with what it was taken.</p>;
  const row = "flex items-center gap-2.5 [&_svg]:size-4 [&_svg]:shrink-0";
  return (
    <div className="text-[13.5px]">
      <p className="text-muted">This photo tells whoever gets it:</p>
      <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
        {place ? <li className={cn(row, "font-semibold text-rose-ink")}><MapPin aria-hidden="true" /><span className="font-mono tabular-nums">{degree(place.latitude, "N", "S")}, {degree(place.longitude, "E", "W")}</span></li> : null}
        {camera ? <li className={row}><Camera className="text-muted" aria-hidden="true" />{camera}</li> : null}
        {taken ? <li className={row}><Clock className="text-muted" aria-hidden="true" /><span className="font-mono tabular-nums">{taken.replace(/^(\d{4}):(\d\d):(\d\d)/, "$1-$2-$3")}</span></li> : null}
      </ul>
      <p className="mt-2 text-muted">None of it gets into the new file.</p>
    </div>
  );
}

function Batch({ files, more }: { files: readonly TrayFile[]; more: number }) {
  const log = useAccount((state) => state.log);
  const remove = useTray((state) => state.remove);
  const traces = useTraces(files);
  const [format, setFormat] = useState<BatchFormat>("webp");
  const [quality, setQuality] = useState(80);
  const [width, setWidth] = useState<(typeof WIDTHS)[number]["value"]>("1920");
  const [picked, setPicked] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ key: string; made: Converted | null } | null>(null);
  const [results, setResults] = useState<Record<string, Outcome>>({});
  const [running, setRunning] = useState(false);
  const pool = useRef<Converter | null>(null);
  const tester = useRef<Converter | null>(null);
  const options: BatchOptions = useMemo(() => ({ format, quality, most: width === "all" ? null : Number(width) }), [format, quality, width]);
  const entry = files.find((file) => file.id === picked) ?? files[0]!;
  const settings = `${format}-${format === "png" ? "" : quality}-${width}`;
  const key = `${entry.id}-${settings}`;

  useEffect(() => () => { pool.current?.close(); tester.current?.close(); }, []);
  useEffect(() => {
    pool.current?.close();
    pool.current = null;
    setRunning(false);
    setResults({});
  }, [settings]);

  // The chosen photo is converted while somebody tries the settings, so that they see what a quality looks like and weighs.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      tester.current ??= new Converter(1);
      tester.current.convert(entry.file, options).then((made) => current && setPreview({ key, made })).catch(() => current && setPreview({ key, made: null }));
    }, 260);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [entry.file, options, key]);

  async function start() {
    const mine = new Converter();
    pool.current = mine;
    setResults({});
    setRunning(true);
    const done: Converted[] = [];
    await Promise.all(files.map(async ({ id, file }) => {
      try {
        const made = await mine.convert(file, options);
        done.push(made);
        if (pool.current === mine) setResults((old) => ({ ...old, [id]: { done: made } }));
      } catch (problem) {
        if (pool.current === mine) setResults((old) => ({ ...old, [id]: { failed: problem instanceof Error ? problem.message : "This photo couldn't be converted." } }));
      }
    }));
    if (pool.current !== mine) return;
    mine.close();
    pool.current = null;
    setRunning(false);
    if (done.length > 0) void log("IMAGE_BATCH", done.length, files.reduce((sum, { file }) => sum + file.size, 0), done.reduce((sum, { blob }) => sum + blob.size, 0));
  }
  function cancel() {
    pool.current?.close();
    pool.current = null;
    setRunning(false);
    setResults({});
  }

  const finished = files.flatMap((file) => { const one = results[file.id]; return one && "done" in one ? [{ file, made: one.done }] : []; });
  const complete = !running && finished.length > 0;
  const count = Object.keys(results).length;
  const [before, after] = [finished.reduce((sum, { file }) => sum + file.file.size, 0), finished.reduce((sum, { made }) => sum + made.blob.size, 0)];
  const total = files.reduce((sum, { file }) => sum + file.size, 0);
  const placed = files.filter(({ id }) => traces[id]?.place).length;
  const named = () => {
    const names = distinct(finished.map(({ file }) => safeName(baseName(file.file.name), "photo")), format);
    return finished.map(({ made }, index) => new File([made.blob], names[index]!, { type: made.blob.type }));
  };
  const shareable = complete && typeof navigator.canShare === "function" && navigator.canShare({ files: named() });
  async function saveAll() {
    const ready = named();
    if (ready.length === 1) return save(ready[0]!, ready[0]!.name);
    const content: Zippable = {};
    for (const file of ready) content[file.name] = [new Uint8Array(await file.arrayBuffer()), { level: 0 }];
    save(new Blob([zipSync(content)], { type: "application/zip" }), `Photos ${new Date().toISOString().slice(0, 10)}.zip`);
  }
  const shown = preview?.key === key ? preview.made : null;
  return (
    <ToolFrame
      settings={
        <>
          <Segmented label="Save as" value={format} onChange={setFormat} options={FORMATS} />
          <p className="-mt-3 text-[13px] leading-relaxed text-muted">{ABOUT[format]}</p>
          {format === "png" ? null : (
            <label className="block"><span className="flex justify-between text-[13px] font-medium text-muted">Quality <span className="font-mono text-ink tabular-nums">{quality}</span></span><input type="range" min={30} max={100} step={1} value={quality} onChange={(event) => setQuality(Number(event.target.value))} className="mt-1 h-9 w-full cursor-pointer accent-violet" /></label>
          )}
          <Segmented label="Largest width, in pixels" value={width} onChange={setWidth} options={WIDTHS} />
          {running ? (
            <div className="rounded-xl bg-track p-4" role="status">
              <div className="flex items-baseline justify-between gap-3"><p className="font-semibold">Converting</p><p className="font-mono text-lg tabular-nums">{count} / {files.length}</p></div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-raised-2"><div className="h-full rounded-full bg-violet transition-[width] duration-300" style={{ width: `${Math.max(2, (count / files.length) * 100)}%` }} /></div>
              <Button size="sm" variant="ghost" className="mt-2 -mb-1 ml-auto flex" onClick={cancel}><X /> Cancel</Button>
            </div>
          ) : (
            <>
              {complete ? (
                <div className="rounded-xl border border-emerald/35 bg-emerald/10 p-4" role="status">
                  <p className="flex items-center gap-2 font-semibold"><Check className="size-5 text-emerald-ink" strokeWidth={2.5} aria-hidden="true" />{plural(finished.length, "photo")} ready</p>
                  <p className="mt-2 flex items-baseline gap-2 font-mono tabular-nums"><span className="text-sm text-muted">{formatBytes(before)}</span><ArrowRight className="size-3.5 self-center text-muted" aria-label="to" /><span className="text-xl font-semibold tracking-[-0.03em]">{formatBytes(after)}</span></p>
                  <p className="mt-1 text-[13px] text-muted">{after < before ? `${Math.round((1 - after / before) * 100)}% lighter.` : "Heavier than before. Try another format or a lower quality."} {placed > 0 ? `The place is gone from ${plural(placed, "photo")}.` : ""}</p>
                  <div className="mt-4 flex gap-2">
                    <Button size="sm" variant="primary" className="flex-1" onClick={() => void saveAll()}>{finished.length > 1 ? <FileArchive /> : <Download />} {finished.length > 1 ? "Save all as ZIP" : "Save"}</Button>
                    {shareable ? <Button size="sm" className="flex-1" onClick={() => void navigator.share({ files: named() }).catch(() => undefined)}><Share2 /> Share</Button> : null}
                  </div>
                </div>
              ) : null}
              <Button size="lg" variant={complete ? "secondary" : "primary"} className="w-full" onClick={() => void start()}>{complete ? "Convert again" : `Convert ${plural(files.length, "photo")}`}</Button>
            </>
          )}
        </>
      }
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="min-w-0 truncate font-semibold">{plural(files.length, "photo")} <span className="ml-1 font-mono text-sm font-normal text-muted tabular-nums">{formatBytes(total)}</span></p>
        <FilePicker kinds={["image"]}>{(open) => <Button size="sm" onClick={open}><Plus /> Add photos</Button>}</FilePicker>
      </div>
      <Preview entry={entry} made={shown} busy={preview?.key !== key} />
      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 truncate text-sm font-semibold">{entry.file.name}</p>
        <p className="font-mono text-[13px] text-muted tabular-nums" role="status">{formatBytes(entry.file.size)}{shown ? <> <span aria-hidden="true">→</span><span className="sr-only">becomes</span> <span className={shown.blob.size < entry.file.size ? "text-emerald-ink" : "text-rose-ink"}>{formatBytes(shown.blob.size)}</span>, {shown.width} × {shown.height}</> : null}</p>
      </div>
      <div className="mt-3 border-t pt-4">{traces[entry.id] ? <Notes traces={traces[entry.id]!} /> : <p className="text-[13px] text-muted">Reading what the photo says about you</p>}</div>
      {placed > 1 ? <p className="mt-4 flex items-center gap-2 text-[13.5px] font-medium text-rose-ink"><MapPin className="size-4" aria-hidden="true" />{placed} of {files.length} photos hold the place where they were taken.</p> : null}
      <ul className="-mx-1.5 mt-5 grid grid-cols-3 gap-2.5 p-1.5 max-lg:max-h-[46dvh] max-lg:overflow-y-auto sm:grid-cols-4 xl:grid-cols-6" aria-label="Photos">
        {files.map(({ id, file, probe }) => {
          const one = results[id];
          const placeKnown = traces[id]?.place;
          return (
            <li key={id} className="group relative">
              <button type="button" onClick={() => setPicked(id)} aria-pressed={id === entry.id} aria-label={file.name} className="block w-full rounded-xl text-left">
                <span className={cn("relative grid aspect-square place-items-center overflow-hidden rounded-xl bg-track bg-cover bg-center transition-shadow", id === entry.id && "shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--color-violet)]")} style={probe?.strip ? { backgroundImage: `url(${probe.strip.url})` } : undefined}>
                  {probe?.playable === false ? <ImageOff className="size-6 text-faint" strokeWidth={1.5} aria-hidden="true" /> : null}
                  {running && !one ? <span className="absolute inset-0 grid place-items-center bg-black/45"><LoaderCircle className="size-5 animate-spin text-white" aria-hidden="true" /></span> : null}
                  {placeKnown ? <span className={cn("absolute bottom-1.5 left-1.5 grid size-6 place-items-center rounded-full text-white", one && "done" in one ? "bg-emerald" : "bg-rose")} title={one && "done" in one ? "The place was removed" : "Holds the place where it was taken"}>{one && "done" in one ? <MapPinOff className="size-3.5" aria-hidden="true" /> : <MapPin className="size-3.5" aria-hidden="true" />}</span> : null}
                </span>
                <span className="mt-1.5 block truncate font-mono text-[11.5px] text-muted tabular-nums">{one && "done" in one ? <span className={one.done.blob.size < file.size ? "text-emerald-ink" : "text-rose-ink"}>{formatBytes(one.done.blob.size)}</span> : one ? <span className="text-rose-ink" title={one.failed}>not converted</span> : formatBytes(file.size)}</span>
              </button>
              <button type="button" aria-label={`Remove ${file.name}`} onClick={() => remove(id)} className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-black/65 text-white transition-opacity hoverable:opacity-0 hoverable:group-focus-within:opacity-100 hoverable:group-hover:opacity-100"><X className="size-3.5" /></button>
            </li>
          );
        })}
      </ul>
      {more > 0 ? <p className="mt-4 text-[13px] text-muted">{MOST_PHOTOS} photos at a time. {plural(more, "more photo")} {more === 1 ? "waits" : "wait"} in your tray until you remove some.</p> : null}
    </ToolFrame>
  );
}

export default function BatchTool() {
  const files = useTray((state) => state.files);
  const photos = useMemo(() => files.filter((entry) => entry.kind === "image"), [files]);
  const now = useMemo(() => photos.slice(0, MOST_PHOTOS), [photos]);
  if (now.length === 0) return <EmptyTool slug="image-batch" />;
  return <Batch files={now} more={photos.length - now.length} />;
}
