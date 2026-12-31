"use client";

import { create } from "zustand";
import type { Arriving } from "@/lib/kept";
import { cutPhoto, type Cut } from "@/lib/photo/cutter";
import { useAccount } from "./account";
import { useTray, type TrayFile } from "./tray";

export type CutState = { status: "working"; label: string; arriving: Arriving | null } | { status: "done"; cut: Cut } | { status: "failed"; message: string };

interface CutsState {
  /** By the file in the tray, so that a finished cutout is still there after a look at another tool. */
  all: Record<string, CutState>;
  start: (entry: TrayFile) => Promise<void>;
  cancel: (id: string) => void;
}
const stops = new Map<string, AbortController>();
/** Each cutout is a full picture in memory. */
const MOST = 6;

export const useCuts = create<CutsState>((set, get) => {
  const put = (id: string, state: CutState | null) => set(({ all }) => {
    const rest = Object.entries(all).filter(([key]) => key !== id);
    const old = all[id];
    if (old?.status === "done" && old !== state) old.cut.picture.close();
    const done = rest.filter(([, one]) => one.status === "done");
    const [first] = done;
    if (state?.status === "done" && done.length >= MOST && first && first[1].status === "done") {
      first[1].cut.picture.close();
      rest.splice(rest.indexOf(first), 1);
    }
    return { all: Object.fromEntries(state ? [...rest, [id, state]] : rest) };
  });
  return {
    all: {},
    async start({ id, file }) {
      if (get().all[id]?.status === "working") return;
      const stop = new AbortController();
      stops.set(id, stop);
      put(id, { status: "working", label: "Getting ready", arriving: null });
      try {
        const cut = await cutPhoto(file, stop.signal, (step) => !stop.signal.aborted && put(id, { status: "working", ...step }));
        put(id, { status: "done", cut });
        void useAccount.getState().log("BACKGROUND_REMOVER", 1, file.size, file.size);
      } catch (problem) {
        put(id, stop.signal.aborted ? null : { status: "failed", message: problem instanceof Error ? problem.message : "That didn't work. Try again." });
      } finally {
        stops.delete(id);
      }
    },
    cancel(id) {
      stops.get(id)?.abort();
      if (get().all[id]) put(id, null);
    },
  };
});

useTray.subscribe(({ files }) => {
  const { all, cancel } = useCuts.getState();
  for (const id of Object.keys(all)) if (!files.some((file) => file.id === id)) cancel(id);
});
