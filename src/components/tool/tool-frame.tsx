"use client";

import { motion } from "framer-motion";
import { FolderOpen, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Vignette } from "@/components/hub/vignettes";
import { FilePicker } from "@/components/tray/file-picker";
import { Button } from "@/components/ui/button";
import type { FileKind } from "@/lib/files";
import { toolBySlug, type ToolSlug } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { useTray, type TrayFile } from "@/stores/tray";

const TAKES: Record<FileKind, string> = { video: "a video", audio: "a recording", image: "photos" };

/** The picture on the left, the settings on the right, and on a phone one after the other. */
export function ToolFrame({ children, settings }: { children: ReactNode; settings: ReactNode }) {
  const dragging = useTray((state) => state.dragging);
  return (
    <div className="mt-8 grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-7">
      <div className={cn("min-w-0 rounded-2xl transition-shadow", dragging && "shadow-[0_0_0_2px_var(--color-violet)]")}>{children}</div>
      <aside aria-label="Settings" className="glass space-y-6 rounded-2xl p-5 sm:p-6 lg:sticky lg:top-[88px]">{settings}</aside>
    </div>
  );
}

export function EmptyTool({ slug, children }: { slug: ToolSlug; children?: ReactNode }) {
  const tool = toolBySlug(slug);
  const dragging = useTray((state) => state.dragging);
  if (!tool) return null;
  return (
    <div className={cn("glass mt-8 grid min-h-[440px] place-items-center rounded-2xl p-6 transition-[border-color]", dragging && "border-violet")}>
      <div className="w-full max-w-[440px] text-center">
        <motion.div initial="rest" animate={dragging ? "active" : "rest"} whileHover="active" className="h-[220px]"><Vignette slug={slug} /></motion.div>
        <p className="mt-6 text-xl font-bold tracking-[-0.03em]">{dragging ? "Let go to open" : `Add ${tool.accepts.map((kind) => TAKES[kind]).join(" or ")}`}</p>
        <FilePicker kinds={tool.accepts}>{(open) => <Button variant="primary" size="lg" className="mt-5" onClick={open}><FolderOpen strokeWidth={2} /> Choose files</Button>}</FilePicker>
        {children ? <div>{children}</div> : null}
      </div>
    </div>
  );
}

/** Which of the files in the tray this tool works on. */
export function Chooser({ files, value, onChange, kinds }: { files: readonly TrayFile[]; value: string; onChange: (id: string) => void; kinds: readonly FileKind[] }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      {files.length > 1 ? (
        <select aria-label="File" value={value} onChange={(event) => onChange(event.target.value)} className="h-10 min-w-0 max-w-[420px] rounded-xl border border-line-strong bg-raised px-3 text-sm font-semibold">
          {files.map((entry) => <option key={entry.id} value={entry.id}>{entry.file.name}</option>)}
        </select>
      ) : <p className="min-w-0 truncate font-semibold" title={files[0]?.file.name}>{files[0]?.file.name}</p>}
      <FilePicker kinds={kinds}>{(open) => <Button size="sm" onClick={open}><Plus /> Add media</Button>}</FilePicker>
    </div>
  );
}

export function NameField({ value, onChange, ending }: { value: string; onChange: (value: string) => void; ending: string }) {
  return (
    <label className="block">
      <span className="mb-2 block text-[13px] font-medium text-muted">File name</span>
      <span className="flex h-12 items-center rounded-xl border border-line-strong bg-canvas pr-3.5 focus-within:border-violet focus-within:outline-2 focus-within:outline-violet/50">
        <input value={value} maxLength={120} autoComplete="off" spellCheck={false} onChange={(event) => onChange(event.target.value)} className="h-full min-w-0 flex-1 bg-transparent pl-3.5 text-base outline-none sm:text-[15px]" />
        <span className="font-mono text-[13px] text-faint">{ending}</span>
      </span>
    </label>
  );
}
