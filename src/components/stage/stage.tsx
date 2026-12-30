"use client";

import { motion } from "framer-motion";
import { FolderOpen, LoaderCircle, Pause, Play, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo } from "react";
import { ToolIcon } from "@/components/tool-icon";
import { FilePicker } from "@/components/tray/file-picker";
import { Button } from "@/components/ui/button";
import { formatBytes, plural } from "@/lib/format";
import { clock, timecode } from "@/lib/media/time";
import { layout } from "@/lib/media/timeline";
import { toolsFor } from "@/lib/tools";
import { cn, SPRING } from "@/lib/utils";
import { useTray, type TrayFile } from "@/stores/tray";
import { SAMPLES } from "./scenes";
import { Timeline } from "./timeline";
import { useDeck } from "./use-deck";
import { Viewer } from "./viewer";

/** How long a photo stays on the screen when the timeline plays. */
const PHOTO_SECONDS = 4;

function Facts({ entry }: { entry: TrayFile }) {
  const { probe, file, kind } = entry;
  const facts = [
    ["Size", formatBytes(file.size)],
    ...(probe && probe.duration > 0 ? [["Length", clock(probe.duration)]] : []),
    ...(probe && probe.width > 0 ? [["Picture", `${probe.width} × ${probe.height}`]] : []),
    ...(probe && probe.duration > 0 ? [["Data rate", `${Math.round((file.size * 8) / probe.duration / 1000).toLocaleString("en-US")} kbps`]] : []),
  ];
  return (
    <div>
      <p className="truncate font-semibold" title={file.name}>{file.name}</p>
      <dl className="mt-3 flex flex-wrap gap-x-7 gap-y-3">
        {facts.map(([label, value]) => <div key={label}><dt className="text-xs text-faint">{label}</dt><dd className="mt-0.5 font-mono text-sm tabular-nums">{value}</dd></div>)}
        {probe === null ? <div className="flex items-center gap-2 self-end text-sm text-muted" role="status"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />Reading the {kind === "image" ? "photo" : "recording"}</div> : null}
      </dl>
    </div>
  );
}

export function Stage() {
  const files = useTray((state) => state.files);
  const dragging = useTray((state) => state.dragging);
  const remove = useTray((state) => state.remove);
  const example = files.length === 0;
  const placed = useMemo(() => layout(example ? SAMPLES : files.map((entry) => ({ id: entry.id, duration: entry.probe?.duration || PHOTO_SECONDS })), 0.1), [example, files]);
  const deck = useDeck(placed);
  const entry = files.find((file) => file.id === deck.clip?.id) ?? null;
  const { play, pause } = deck;

  // The example plays once by itself, so that nobody has to guess what this is. It stops as soon as somebody touches it.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => useTray.getState().files.length === 0 && play(), 700);
    return () => clearTimeout(timer);
  }, [play]);
  // Somebody's own recording never starts by itself, not even when the example was still running.
  useEffect(() => pause(), [example, pause]);

  const size = files.reduce((sum, one) => sum + one.file.size, 0);
  const tools = toolsFor(files.map((one) => one.kind)).slice(0, 4);
  return (
    <section aria-label="Your media" className="relative isolate">
      <div className="grid items-center gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.32fr)]">
        <div className="relative z-10">
          {example ? (
            <>
              <h1 className="text-[44px] leading-[0.98] font-extrabold tracking-[-0.05em] sm:text-[60px] xl:text-[76px]">Big files.<br />No upload.</h1>
              <p className="mt-6 max-w-[44ch] text-base leading-relaxed text-muted md:text-[17px]">Compress, trim, transcribe and record on your own device. Drop a video, a recording or a photo, and it opens right here.</p>
              <FilePicker>{(open) => <Button variant="primary" size="lg" className="mt-8" onClick={open}><FolderOpen strokeWidth={2} /> Choose media</Button>}</FilePicker>
            </>
          ) : (
            <>
              <h1 className="text-[36px] leading-[1] font-extrabold tracking-[-0.045em] sm:text-[48px] xl:text-[56px]">{plural(files.length, "file")},<br /><span className="tabular-nums">{formatBytes(size)}</span></h1>
              <p className="mt-4 text-base text-muted">Open in this tab, and nowhere else.</p>
              {entry ? <div className="mt-6 border-t pt-5"><Facts entry={entry} /></div> : null}
              <ul className="mt-6 flex flex-wrap gap-2">
                {tools.map((tool) => <li key={tool.slug}><Link href={`/tools/${tool.slug}`} className="flex h-11 items-center gap-2.5 rounded-xl border border-line-strong bg-track px-3.5 text-sm font-semibold transition-colors hover:border-violet hover:bg-violet/12"><ToolIcon slug={tool.slug} className="size-[18px] text-violet-ink" />{tool.name}</Link></li>)}
              </ul>
            </>
          )}
        </div>
        <Viewer deck={deck} entry={entry}>
          <motion.div initial={false} animate={{ opacity: dragging ? 1 : 0 }} transition={{ duration: 0.15 }} className="pointer-events-none absolute inset-0 grid place-items-center bg-[#0d0820]/85 text-center text-white" aria-hidden={!dragging}>
            <motion.p initial={false} animate={{ scale: dragging ? 1 : 0.94 }} transition={SPRING} className="text-2xl font-bold tracking-[-0.03em]">Let go to open</motion.p>
          </motion.div>
        </Viewer>
      </div>

      <div className={cn("glass relative mt-9 rounded-2xl p-4 transition-[border-color] sm:p-5 lg:mt-11", dragging && "border-violet")}>
        <div className="mb-4 flex items-center gap-4">
          <button type="button" onClick={deck.toggle} aria-label={deck.playing ? "Pause" : "Play"} className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-canvas transition-[scale] active:scale-95">{deck.playing ? <Pause className="size-[18px]" fill="currentColor" strokeWidth={0} /> : <Play className="size-[18px] translate-x-px" fill="currentColor" strokeWidth={0} />}</button>
          <p className="font-mono text-[15px] tabular-nums sm:text-lg">{timecode(deck.time)}<span className="text-faint"> / {clock(deck.clip?.duration ?? 0)}</span></p>
          {example ? <p className="ml-auto hidden text-[13px] text-faint sm:block">An example. Your own media takes its place.</p> : <FilePicker>{(open) => <Button size="sm" className="ml-auto" onClick={open}><Plus /> Add media</Button>}</FilePicker>}
        </div>
        <Timeline deck={deck} placed={placed} files={files} onRemove={remove} />
      </div>
    </section>
  );
}
