"use client";

import { create } from "zustand";
import { detectKind, type FileKind } from "@/lib/files";
import { plural } from "@/lib/format";
import { probe, type Probe } from "@/lib/media/probe";

export interface TrayFile {
  id: string;
  file: File;
  kind: FileKind;
  /** Null until the browser has looked into the file. */
  probe: Probe | null;
}

interface TrayState {
  files: TrayFile[];
  /** A drag with files is over the window. */
  dragging: boolean;
  sheetOpen: boolean;
  notice: string | null;
  add: (files: Iterable<File>) => Promise<TrayFile[]>;
  remove: (id: string) => void;
  clear: () => void;
  setDragging: (dragging: boolean) => void;
  setSheetOpen: (open: boolean) => void;
  dismiss: () => void;
}

const forget = (entry: TrayFile) => entry.probe?.strip && URL.revokeObjectURL(entry.probe.strip.url);

/** One file after the other. Several videos decoding at once bring a phone to its knees. */
let queue: Promise<unknown> = Promise.resolve();

/** The files somebody is working on. They live in the memory of this tab: nothing here is written to disk or sent anywhere. */
export const useTray = create<TrayState>((set, get) => {
  function look(entry: TrayFile) {
    const here = () => get().files.some((file) => file.id === entry.id);
    const run = async () => {
      if (!here()) return;
      const put = (found: Probe) => {
        if (!here()) return found.strip && URL.revokeObjectURL(found.strip.url);
        set((state) => ({ files: state.files.map((file) => (file.id === entry.id ? { ...file, kind: found.kind, probe: found } : file)) }));
      };
      // HEVC video on some computers, MKV on most: the browser can't show them, but they stay in the tray for the tools.
      await probe(entry.file, entry.kind, put).catch(() => put({ kind: entry.kind, duration: 0, width: 0, height: 0, strip: null, peaks: null, playable: false, done: true }));
    };
    // A photo is read in a moment and doesn't wait behind an hour of video.
    if (entry.kind === "image") void run();
    else queue = queue.then(run);
  }
  return {
    files: [],
    dragging: false,
    sheetOpen: false,
    notice: null,
    async add(incoming) {
      const checked = await Promise.all(
        [...incoming].map(async (file) => {
          const kind = file.size > 0 ? await detectKind(file).catch(() => null) : null;
          return { file, kind };
        }),
      );
      const accepted = checked.flatMap(({ file, kind }): TrayFile[] => (kind ? [{ id: crypto.randomUUID(), file, kind, probe: null }] : []));
      const refused = checked.filter(({ kind }) => !kind).map(({ file }) => file.name);
      const what = refused.length === 1 ? `“${refused[0]}” can't be opened` : `${plural(refused.length, "file")} can't be opened`;
      set((state) => ({
        files: [...state.files, ...accepted],
        notice: refused.length > 0 ? `${what}. Use a video, a sound recording, or a JPG, PNG, WebP or AVIF photo.` : null,
      }));
      accepted.forEach(look);
      return accepted;
    },
    remove: (id) => {
      get().files.filter((entry) => entry.id === id).forEach(forget);
      set((state) => ({ files: state.files.filter((entry) => entry.id !== id) }));
    },
    clear: () => {
      get().files.forEach(forget);
      set({ files: [], notice: null });
    },
    setDragging: (dragging) => set({ dragging }),
    setSheetOpen: (sheetOpen) => set({ sheetOpen }),
    dismiss: () => set({ notice: null }),
  };
});
