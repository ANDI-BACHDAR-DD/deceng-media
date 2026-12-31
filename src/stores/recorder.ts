"use client";

import { create } from "zustand";
import { audioCommand, finishCommand } from "@/lib/ffmpeg/commands";
import { withEngine } from "@/lib/ffmpeg/engine";
import { recordingName } from "@/lib/recorder/formats";
import { RecorderError, Session, type Wishes } from "@/lib/recorder/session";
import { useAccount } from "./account";

export interface Take {
  file: File;
  seconds: number;
  /** Why the file isn't in the wanted form, if it isn't. */
  note: string | null;
}
export type RecorderPhase =
  | { is: "idle" }
  | { is: "asking" }
  | { is: "counting"; left: number }
  | { is: "recording" | "paused" }
  | { is: "finishing" }
  | { is: "done"; take: Take }
  | { is: "failed"; message: string };

interface RecorderState {
  phase: RecorderPhase;
  /** Lives here and not in the page, so a demo can go through other pages of the app while it records. */
  session: Session | null;
  begin: (wishes: Wishes) => Promise<void>;
  pause: () => void;
  resume: () => void;
  stop: () => Promise<void>;
  /** Stops without keeping anything. */
  discard: () => void;
}

const TYPE = { mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg" } as const;
/** Above this, a second copy in memory is too much for many computers. The file is kept as the browser wrote it. */
const MOST_BYTES = 1_200_000_000;

async function finish(raw: Blob, wishes: Wishes, seconds: number): Promise<Take> {
  const { mode, format } = wishes;
  const name = recordingName(new Date(), mode);
  const written = format.mime.includes("mp4") ? "mp4" : "webm";
  const ending = (container: string) => (mode === "voice" && container === "mp4" ? "m4a" : container);
  const wanted = format.container;
  const type = mode === "voice" && wanted !== "mp3" ? `audio/${written}` : TYPE[wanted];
  if (raw.size <= MOST_BYTES) {
    try {
      const blob = await withEngine([new File([raw], `raw.${written}`)], new AbortController().signal, async (work) => {
        const output = work.output(`take.${ending(wanted)}`);
        await work.run(wanted === "mp3" ? audioCommand(work.inputs[0]!, output, "mp3", "off") : finishCommand(work.inputs[0]!, output), seconds, () => undefined);
        return work.take(output, type);
      });
      return { file: new File([blob], `${name}.${ending(wanted)}`, { type }), seconds, note: null };
    } catch {
      // The recording exists already. Whatever went wrong here must not cost it.
    }
  }
  const own = mode === "voice" ? `audio/${written}` : TYPE[written];
  return { file: new File([raw], `${name}.${ending(written)}`, { type: own }), seconds, note: wanted === "mp3" ? "The MP3 couldn't be made, so this is the original recording." : "This is the recording as the browser wrote it. Some players can't jump in it until it was trimmed or compressed." };
}

const warn = (event: BeforeUnloadEvent) => event.preventDefault();

export const useRecorder = create<RecorderState>((set, get) => ({
  phase: { is: "idle" },
  session: null,
  async begin(wishes) {
    if (get().session || get().phase.is === "asking") return;
    set({ phase: { is: "asking" } });
    let session: Session;
    try {
      session = await Session.open(wishes);
    } catch (problem) {
      return set({ phase: { is: "failed", message: problem instanceof RecorderError ? problem.message : "The recording couldn't begin. Reload the page and try again." } });
    }
    set({ session });
    session.onEnded = () => void get().stop();
    // Time to bring the right window to the front.
    for (let left = 3; left > 0; left -= 1) {
      set({ phase: { is: "counting", left } });
      await new Promise((resolve) => setTimeout(resolve, 1000));
      if (get().session !== session) return;
    }
    try {
      session.start();
      window.addEventListener("beforeunload", warn);
      set({ phase: { is: "recording" } });
    } catch {
      session.close();
      set({ session: null, phase: { is: "failed", message: "This browser can't record in that format. Choose the other one." } });
    }
  },
  pause() {
    get().session?.pause();
    if (get().phase.is === "recording") set({ phase: { is: "paused" } });
  },
  resume() {
    get().session?.resume();
    if (get().phase.is === "paused") set({ phase: { is: "recording" } });
  },
  async stop() {
    const { session, phase } = get();
    if (!session) return;
    if (phase.is !== "recording" && phase.is !== "paused") return get().discard();
    set({ phase: { is: "finishing" } });
    const raw = await session.stop();
    const { seconds } = session.watch;
    if (raw.size === 0) {
      window.removeEventListener("beforeunload", warn);
      return set({ session: null, phase: { is: "failed", message: "The recording is empty. Record for at least a second." } });
    }
    const take = await finish(raw, session.wishes, seconds);
    window.removeEventListener("beforeunload", warn);
    set({ session: null, phase: { is: "done", take } });
    void useAccount.getState().log("RECORDER", 1, raw.size, take.file.size);
  },
  discard() {
    get().session?.close();
    window.removeEventListener("beforeunload", warn);
    set({ session: null, phase: { is: "idle" } });
  },
}));
