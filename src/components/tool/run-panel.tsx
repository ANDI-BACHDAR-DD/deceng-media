"use client";

import { motion } from "framer-motion";
import { Check, Download, ListPlus, Share2, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { Result, RunState } from "@/hooks/use-run";
import { ENGINE_BYTES, lookForEngine, useEngineState } from "@/lib/ffmpeg/engine";
import { formatBytes } from "@/lib/format";
import { canShare, save, share } from "@/lib/save";
import { useTray } from "@/stores/tray";

function remaining(seconds: number): string {
  if (seconds < 8) return "a few seconds left";
  if (seconds < 55) return `about ${Math.round(seconds / 5) * 5} seconds left`;
  const minutes = Math.round(seconds / 60);
  return `about ${minutes <= 1 ? "a minute" : `${minutes} minutes`} left`;
}

/** The end of every tool: one button, honest progress, and the finished file. */
export function RunPanel<T extends Result>({ action, state, disabled, onRun, onCancel, children }: { action: string; state: RunState<T>; disabled?: boolean; onRun: () => void; onCancel: () => void; children?: ReactNode }) {
  const { arriving, ready } = useEngineState();
  const add = useTray((tray) => tray.add);
  const [added, setAdded] = useState(false);
  const result = state.status === "done" ? state.result : null;
  useEffect(() => setAdded(false), [result]);
  useEffect(() => void lookForEngine(), []);

  if (state.status === "working") {
    const share = arriving ? arriving.done / arriving.total : state.share;
    const label = arriving ? "Fetching the video engine" : state.label;
    const detail = arriving ? `${formatBytes(arriving.done)} of ${formatBytes(arriving.total)}. Only this once.` : state.left !== null ? remaining(state.left) : "";
    return (
      <div className="rounded-xl bg-track p-4" role="status" aria-live="polite">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-semibold">{label}</p>
          <p className="font-mono text-lg tabular-nums">{Math.floor(share * 100)}%</p>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-raised-2"><motion.div className="h-full rounded-full bg-violet" initial={false} animate={{ width: `${Math.max(2, share * 100)}%` }} transition={{ type: "spring", stiffness: 120, damping: 24 }} /></div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-[13px] text-muted">{detail}</p>
          <Button size="sm" variant="ghost" onClick={onCancel}><X /> Cancel</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {result ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-emerald/35 bg-emerald/10 p-4" role="status">
          <div className="flex gap-3">
            <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-emerald text-[#02180f]"><Check className="size-3.5" strokeWidth={3.5} aria-hidden="true" /></span>
            <div className="min-w-0">
              <p className="truncate font-semibold" title={result.name}>{result.name}</p>
              <p className="mt-0.5 font-mono text-[13px] text-muted tabular-nums">{formatBytes(result.blob.size)}</p>
            </div>
          </div>
          {children}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" variant="primary" className="flex-1" onClick={() => save(result.blob, result.name)}><Download /> Save</Button>
            {canShare(result.blob, result.name) ? <Button size="sm" className="flex-1" onClick={() => void share(result.blob, result.name)}><Share2 /> Share</Button> : null}
            <Button size="sm" className="flex-1" disabled={added} onClick={() => { setAdded(true); void add([new File([result.blob], result.name, { type: result.blob.type })]); }}><ListPlus /> {added ? "Added" : "Add to media"}</Button>
          </div>
        </motion.div>
      ) : null}
      {state.status === "failed" ? <p role="alert" className="rounded-xl bg-rose/10 p-4 text-sm leading-relaxed text-rose-ink">{state.message}</p> : null}
      <Button variant={result ? "secondary" : "primary"} size="lg" className="w-full" disabled={disabled} onClick={onRun}>{action}</Button>
      {!ready && !result ? <p className="text-center text-xs leading-relaxed text-faint">The first time, this fetches the video engine: about {Math.round(ENGINE_BYTES.threads / 3_400_000)} MB. After that it works offline.</p> : null}
    </div>
  );
}
