"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isAbort } from "@/lib/ffmpeg/engine";

export interface Result {
  blob: Blob;
  name: string;
}
export type RunState<T extends Result> =
  | { status: "idle" }
  | { status: "working"; label: string; share: number; left: number | null }
  | { status: "done"; result: T }
  | { status: "failed"; message: string };

export type Report = (label: string, share: number) => void;

/** One job of a tool, from the press of the button to the finished file. */
export function useRun<T extends Result>() {
  const [state, setState] = useState<RunState<T>>({ status: "idle" });
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const run = useCallback(async (job: (signal: AbortSignal, report: Report) => Promise<T>): Promise<T | null> => {
    stop.current?.abort();
    const mine = new AbortController();
    stop.current = mine;
    let since = { label: "", at: 0, share: 0 };
    setState({ status: "working", label: "Getting ready", share: 0, left: null });
    const report: Report = (label, share) => {
      if (mine.signal.aborted) return;
      const now = performance.now();
      if (label !== since.label || share < since.share) since = { label, at: now, share };
      const [passed, gained] = [(now - since.at) / 1000, share - since.share];
      // A guess from the first moments would jump around.
      setState({ status: "working", label, share, left: passed > 2.5 && gained > 0.01 ? (passed / gained) * (1 - share) : null });
    };
    try {
      const result = await job(mine.signal, report);
      if (mine.signal.aborted) return null;
      setState({ status: "done", result });
      return result;
    } catch (problem) {
      if (mine.signal.aborted || isAbort(problem)) {
        if (stop.current === mine) setState({ status: "idle" });
      } else setState({ status: "failed", message: problem instanceof Error ? problem.message : "That didn't work. Try again." });
      return null;
    }
  }, []);
  const cancel = useCallback(() => {
    stop.current?.abort();
    setState({ status: "idle" });
  }, []);
  /** Another setting makes a finished file out of date. */
  const reset = useCallback(() => setState((old) => (old.status === "working" ? old : { status: "idle" })), []);
  return { state, run, cancel, reset };
}
