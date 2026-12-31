"use client";

import { create } from "zustand";
import { detectKind, type FileKind } from "@/lib/files";
import { plural } from "@/lib/format";
import { draw, measure, type Probe } from "@/lib/media/probe";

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
  /** What the video engine found out about a file that the browser can't open. */
  learn: (id: string, found: Pick<Probe, "duration" | "width" | "height">) => void;
  setDragging: (dragging: boolean) => void;
  setSheetOpen: (open: boolean) => void;
  dismiss: () => void;
}

const forget = (entry: TrayFile) => entry.probe?.strip && URL.revokeObjectURL(entry.probe.strip.url);

/**
 * One file after the other, because several videos decoding at once bring a phone to its knees. The lengths have a line of their own:
 * joining clips needs all of them, and shouldn't wait for the pictures of the first.
 */
let sizes: Promise<unknown> = Promise.resolve();
let drawings: Promise<unknown> = Promise.resolve();

/** The files somebody is working on. They live in the memory of this tab: nothing here is written to disk or sent anywhere. */
export const useTray = create<TrayState>((set, get) => {
  function look(entry: TrayFile) {
    const here = () => get().files.some((file) => file.id === entry.id);
    const put = (change: Partial<Probe> & Pick<Probe, "strip">, whole?: Probe) => {
      if (!here()) return change.strip && URL.revokeObjectURL(change.strip.url);
      set((state) => ({
        files: state.files.map((file) => {
          if (file.id !== entry.id) return file;
          const found = whole ?? (file.probe ? { ...file.probe, ...change } : null);
          return found ? { ...file, kind: found.kind, probe: found } : file;
        }),
      }));
    };
    const size = async () => {
      if (!here()) return;
      // HEVC video on some computers, MKV on most: the browser can't show them, but they stay in the tray for the tools.
      const found = await measure(entry.file, entry.kind).catch((): Probe => ({ kind: entry.kind, duration: 0, width: 0, height: 0, strip: null, peaks: null, playable: false, done: true }));
      put(found, found);
      if (!found.done) drawings = drawings.then(async () => here() && (await draw(entry.file, found, put).catch(() => put({ strip: null, done: true }))));
    };
    // A photo is read in a moment and doesn't wait behind an hour of video.
    if (entry.kind === "image") void size();
    else sizes = sizes.then(size);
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
    learn: (id, found) => set((state) => ({ files: state.files.map((file) => (file.id === id && file.probe ? { ...file, probe: { ...file.probe, ...found } } : file)) })),
    setDragging: (dragging) => set({ dragging }),
    setSheetOpen: (sheetOpen) => set({ sheetOpen }),
    dismiss: () => set({ notice: null }),
  };
});
