"use client";

import { motion } from "framer-motion";
import { FolderOpen, Hourglass, Plus } from "lucide-react";
import { Vignette } from "@/components/hub/vignettes";
import { FileList } from "@/components/tray/file-list";
import { FilePicker } from "@/components/tray/file-picker";
import { Button } from "@/components/ui/button";
import type { FileKind } from "@/lib/files";
import { formatBytes, plural } from "@/lib/format";
import { toolBySlug, type ToolSlug } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { useTray } from "@/stores/tray";

const TAKES: Record<FileKind, string> = { video: "a video", audio: "a recording", image: "photos" };

/** Holds the media for a tool, and says honestly when its engine is still on the way. */
export function ComingTool({ slug }: { slug: ToolSlug }) {
  const tool = toolBySlug(slug);
  const all = useTray((state) => state.files);
  const dragging = useTray((state) => state.dragging);
  if (!tool) return null;
  const files = all.filter((entry) => tool.accepts.includes(entry.kind));
  const others = tool.accepts.length > 0 ? all.length - files.length : 0;
  const size = files.reduce((sum, entry) => sum + entry.file.size, 0);
  return (
    <div className="mt-8 grid grid-cols-1 gap-4 md:mt-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section aria-label="Media" className={cn("glass flex min-h-[380px] flex-col rounded-2xl p-6 transition-[border-color] lg:min-h-[500px]", dragging && "border-violet")}>
        {files.length === 0 ? (
          <div className="m-auto w-full max-w-[440px] text-center">
            <motion.div initial="rest" animate={dragging ? "active" : "rest"} whileHover="active" className="h-[220px]"><Vignette slug={slug} /></motion.div>
            {tool.accepts.length > 0 ? (
              <>
                <p className="mt-7 text-xl font-bold tracking-[-0.03em]">{dragging ? "Let go to open" : `Add ${tool.accepts.map((kind) => TAKES[kind]).join(" or ")}`}</p>
                <FilePicker kinds={tool.accepts}>{(open) => <Button variant="primary" size="lg" className="mt-5" onClick={open}><FolderOpen strokeWidth={2} /> Choose files</Button>}</FilePicker>
              </>
            ) : <p className="mt-9 text-xl font-bold tracking-[-0.03em]">Nothing to add. This one makes its own.</p>}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold">{plural(files.length, "file")} <span className="ml-1.5 font-mono text-sm font-normal text-muted tabular-nums">{formatBytes(size)}</span></p>
              <FilePicker kinds={tool.accepts}>{(open) => <Button size="sm" onClick={open}><Plus /> Add media</Button>}</FilePicker>
            </div>
            <FileList files={files} className="mt-4" />
          </>
        )}
        {others > 0 ? <p className="mt-auto pt-5 text-center text-[13px] text-muted">{plural(others, "other file")} in your tray {others === 1 ? "doesn't" : "don't"} fit this tool.</p> : null}
      </section>
      <aside className="glass flex flex-col rounded-2xl p-6">
        <h2 className="text-lg font-bold tracking-[-0.025em]">What you will be able to do</h2>
        <ul className="mt-3 divide-y">{tool.steps.map((step) => <li key={step} className="py-3.5 text-[15px] leading-snug">{step}</li>)}</ul>
        <div className="mt-auto pt-6">
          <div className="flex gap-3.5 rounded-xl bg-track p-4">
            <Hourglass className="mt-0.5 size-[18px] shrink-0 text-violet-ink" strokeWidth={1.75} aria-hidden="true" />
            <p className="text-sm leading-relaxed"><span className="font-semibold">This tool is not finished yet.</span> <span className="text-muted">It arrives in phase {tool.phase} of 4. {tool.accepts.length > 0 ? "Media you add waits in your tray." : ""}</span></p>
          </div>
        </div>
      </aside>
    </div>
  );
}
