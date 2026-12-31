"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useElapsed } from "@/components/tool/recorder/meters";
import { clock } from "@/lib/media/time";
import { useRecorder } from "@/stores/recorder";
import { useTranscripts } from "@/stores/transcripts";

const LOOK = "flex h-9 items-center gap-2 rounded-full px-3.5 font-mono text-[12.5px] font-semibold tabular-nums";

const MARK = /^(●|Paused) [\d:]+ /;

/** The way back to work that goes on while somebody looks at another page. */
export function JobPill() {
  const path = usePathname();
  const { phase, session } = useRecorder();
  const seconds = useElapsed(session);
  const recording = phase.is === "recording" || phase.is === "paused";
  const share = useTranscripts((state) => (state.running ? (state.all[state.running]?.share ?? 0) : null));
  const title = recording ? `${phase.is === "paused" ? "Paused" : "●"} ${clock(seconds)}` : null;
  useEffect(() => {
    if (!title) return;
    // The name of the tab is all that is left to see when another window is in front.
    const plain = () => document.title.replace(MARK, "");
    document.title = `${title} ${plain()}`;
    return () => {
      document.title = plain();
    };
  }, [title, path]);
  if (recording && path !== "/tools/recorder") return <Link href="/tools/recorder" aria-label="Back to the recording" className={`${LOOK} bg-rose text-white`}><span className="size-2 animate-pulse rounded-full bg-white" aria-hidden="true" />{clock(seconds)}</Link>;
  if (share !== null && path !== "/tools/transcribe") return <Link href="/tools/transcribe" aria-label="Back to the transcript" className={`${LOOK} bg-violet-deep text-white`}>{Math.floor(share * 100)}%<span className="hidden font-sans font-medium sm:inline">transcribed</span></Link>;
  return null;
}
