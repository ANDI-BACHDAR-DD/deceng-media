"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AudioLines, Film, Image as ImageIcon, X } from "lucide-react";
import type { FileKind } from "@/lib/files";
import { formatBytes } from "@/lib/format";
import { clock } from "@/lib/media/time";
import { cn, SPRING } from "@/lib/utils";
import { useTray, type TrayFile } from "@/stores/tray";

const LOOK: Record<FileKind, { icon: typeof Film; color: string }> = {
  video: { icon: Film, color: "bg-violet/15 text-violet-ink" },
  audio: { icon: AudioLines, color: "bg-cyan/15 text-cyan-ink" },
  image: { icon: ImageIcon, color: "bg-rose/15 text-rose-ink" },
};

export function FileList({ files, className }: { files: readonly TrayFile[]; className?: string }) {
  const remove = useTray((state) => state.remove);
  return (
    <ul className={cn("space-y-1", className)}>
      <AnimatePresence initial={false} mode="popLayout">
        {files.map((entry) => {
          const { icon: Icon, color } = LOOK[entry.kind];
          const { probe } = entry;
          return (
            <motion.li key={entry.id} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={SPRING} className="flex items-center gap-3.5 py-2">
              <span aria-hidden="true" className={cn("grid h-11 w-16 shrink-0 place-items-center overflow-hidden rounded-lg", color)}>
                {/* The first frame, out of the strip that the timeline uses. */}
                {probe?.strip ? <span className="size-full bg-cover" style={{ backgroundImage: `url(${probe.strip.url})`, backgroundSize: `${probe.strip.frames * 100}% 100%` }} /> : <Icon className="size-5" strokeWidth={1.75} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium" title={entry.file.name}>{entry.file.name}</span>
                <span className="font-mono text-xs text-faint tabular-nums">{formatBytes(entry.file.size)}{probe && probe.duration > 0 ? `, ${clock(probe.duration)}` : ""}</span>
              </span>
              <button type="button" onClick={() => remove(entry.id)} aria-label={`Remove ${entry.file.name}`} className="grid size-10 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-raised-2 hover:text-ink"><X className="size-4" /></button>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}
