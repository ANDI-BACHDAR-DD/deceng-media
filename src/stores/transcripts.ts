"use client";

import { create } from "zustand";
import type { SavedTranscript, Segment } from "@/lib/database.types";
import { isAbort } from "@/lib/ffmpeg/engine";
import type { Language } from "@/lib/speech/listen";
import { toPlain } from "@/lib/speech/text";
import { transcribe, type Model } from "@/lib/speech/transcriber";
import { SummaryShape, writeSummary } from "@/lib/summary/shape";
import { cloud } from "@/lib/supabase";
import { useAccount } from "./account";
import { useTray, type TrayFile } from "./tray";

export interface Transcript {
  status: "working" | "stopped" | "done" | "failed";
  label: string;
  share: number;
  left: number | null;
  message: string | null;
  language: Language;
  duration: number;
  segments: Segment[];
  /** Plain text with headings, in the language of the transcript. */
  summary: string | null;
  asking: boolean;
  problem: string | null;
  /** Its place in the account, once it is kept there, and whether that copy is up to date. */
  savedId: string | null;
  title: string | null;
  fresh: boolean;
}

interface TranscriptState {
  /** By the file in the tray, or "saved" for one from the account. They outlive the page, so a long job goes on while somebody looks at another tool. */
  all: Record<string, Transcript>;
  running: string | null;
  start: (entry: TrayFile, model: Model, language: Language | "auto") => Promise<void>;
  cancel: () => void;
  correct: (id: string, index: number, text: string) => void;
  summarize: (id: string) => Promise<void>;
  save: (id: string, title: string) => Promise<void>;
  openSaved: (saved: SavedTranscript) => void;
}
export const SAVED = "saved";

const EMPTY: Transcript = { status: "working", label: "Getting ready", share: 0, left: null, message: null, language: "id", duration: 0, segments: [], summary: null, asking: false, problem: null, savedId: null, title: null, fresh: false };
let stop: AbortController | null = null;

export const useTranscripts = create<TranscriptState>((set, get) => {
  const change = (id: string, part: Partial<Transcript>) => set((state) => (state.all[id] ? { all: { ...state.all, [id]: { ...state.all[id], ...part } } } : state));
  return {
    all: {},
    running: null,
    async start(entry, model, language) {
      if (get().running) return;
      const mine = new AbortController();
      stop = mine;
      const { id, file } = entry;
      set((state) => ({ running: id, all: { ...state.all, [id]: EMPTY } }));
      // A phone that goes to sleep stops the work with it.
      const awake = await navigator.wakeLock?.request("screen").catch(() => null);
      let since = { label: "", at: 0, share: 0 };
      try {
        await transcribe(file, model, language, mine.signal, ({ label, share }) => {
          const now = performance.now();
          if (label !== since.label) since = { label, at: now, share };
          const [passed, gained] = [(now - since.at) / 1000, share - since.share];
          change(id, { label, share, left: passed > 6 && gained > 0.01 ? (passed / gained) * (1 - share) : null });
        }, (segments, spoken, duration) => change(id, { language: spoken, duration, segments: [...(get().all[id]?.segments ?? []), ...segments] }));
        const { segments } = get().all[id] ?? EMPTY;
        if (segments.length === 0) change(id, { status: "failed", message: "Nobody seems to speak in this recording." });
        else {
          change(id, { status: "done", share: 1, left: null });
          void useAccount.getState().log("TRANSCRIBE", 1, file.size, new Blob([toPlain(segments)]).size);
        }
      } catch (problem) {
        if (mine.signal.aborted || isAbort(problem)) {
          const written = (get().all[id]?.segments.length ?? 0) > 0;
          if (written) change(id, { status: "stopped", left: null });
          else set((state) => ({ all: Object.fromEntries(Object.entries(state.all).filter(([key]) => key !== id)) }));
        } else change(id, { status: "failed", message: problem instanceof Error ? problem.message : "That didn't work. Try again." });
      } finally {
        void awake?.release().catch(() => undefined);
        if (stop === mine) stop = null;
        set({ running: null });
      }
    },
    cancel: () => stop?.abort(),
    correct(id, index, text) {
      const segments = get().all[id]?.segments;
      if (!segments || segments[index]?.text === text) return;
      change(id, { segments: text.trim() ? segments.map((segment, at) => (at === index ? { ...segment, text: text.trim() } : segment)) : segments.filter((_, at) => at !== index), fresh: false });
    },
    async summarize(id) {
      const one = get().all[id];
      if (!one || one.asking) return;
      change(id, { asking: true, problem: null });
      try {
        const response = await fetch("/api/summary", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: toPlain(one.segments), language: one.language }) });
        const data: unknown = await response.json().catch(() => null);
        const summary = SummaryShape.safeParse(data);
        if (!response.ok || !summary.success) throw new Error(typeof data === "object" && data !== null && "message" in data ? String(data.message) : "The summary didn't come through. Try again.");
        change(id, { asking: false, summary: writeSummary(summary.data, one.language), fresh: false });
      } catch (problem) {
        change(id, { asking: false, problem: problem instanceof TypeError ? "A summary needs a connection. The rest works without one." : problem instanceof Error ? problem.message : "Try again." });
      }
    },
    async save(id, title) {
      const one = get().all[id];
      if (!one) return;
      const row = { title: title.trim().slice(0, 160) || "Transcript", segments: one.segments.map((segment) => ({ ...segment, text: segment.text.slice(0, 2000) })), summary: one.summary };
      const db = await cloud();
      if (one.savedId) {
        const { error } = await db.from("deceng_media_transcripts").update(row).eq("id", one.savedId);
        if (error) throw new Error("The changes weren't saved. Check your connection and try again.");
        return change(id, { title: row.title, fresh: true });
      }
      const { data, error } = await db.from("deceng_media_transcripts").insert({ ...row, language: one.language, duration_seconds: one.duration }).select("id").single();
      if (error) throw new Error("The transcript wasn't saved. Check your connection and try again.");
      change(id, { savedId: data.id, title: row.title, fresh: true });
      void useAccount.getState().refresh();
    },
    openSaved: (saved) => set((state) => ({
      all: { ...state.all, [SAVED]: { ...EMPTY, status: "done", share: 1, language: saved.language === "en" ? "en" : "id", duration: saved.duration_seconds, segments: saved.segments, summary: saved.summary, savedId: saved.id, title: saved.title, fresh: true } },
    })),
  };
});

// Nobody waits for the words of a file that was taken out of the tray.
useTray.subscribe(({ files }) => {
  const { running, cancel } = useTranscripts.getState();
  if (running && !files.some((file) => file.id === running)) cancel();
});
