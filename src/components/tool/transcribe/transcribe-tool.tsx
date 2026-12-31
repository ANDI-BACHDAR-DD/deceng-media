"use client";

import { BookmarkPlus, Check, ClipboardCopy, Download, LoaderCircle, PencilLine, Sparkles, Volume2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { useBlobUrl } from "@/hooks/use-blob-url";
import { useMedia } from "@/hooks/use-media";
import { formatBytes, plural } from "@/lib/format";
import { clock } from "@/lib/media/time";
import { baseName, safeName, save } from "@/lib/save";
import type { Language } from "@/lib/speech/listen";
import { toPlain, toSrt, toTxt, toVtt } from "@/lib/speech/text";
import { modelStatus, useSpeechState, type Model } from "@/lib/speech/transcriber";
import { cloud, cloudConfigured } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { SAVED, useTranscripts, type Transcript } from "@/stores/transcripts";
import { useTray, type TrayFile } from "@/stores/tray";
import { Chooser, EmptyTool, ToolFrame } from "../tool-frame";
import { Recording } from "./recording";
import { Script } from "./script";

const EXPORTS = [
  { ending: "txt", name: "Text", type: "text/plain", make: toTxt },
  { ending: "srt", name: "Subtitles", type: "application/x-subrip", make: toSrt },
  { ending: "vtt", name: "Web captions", type: "text/vtt", make: toVtt },
] as const;

function remaining(seconds: number): string {
  if (seconds < 50) return "less than a minute left";
  const minutes = Math.round(seconds / 60);
  return `about ${minutes <= 1 ? "a minute" : `${minutes} minutes`} left`;
}

function useCopy(): [boolean, (text: string) => void] {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  return [copied, (text) => void navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => undefined)];
}

function Working({ one }: { one: Transcript }) {
  const cancel = useTranscripts((state) => state.cancel);
  const arriving = useSpeechState((state) => state.arriving);
  const share = arriving ? arriving.done / arriving.total : one.share;
  return (
    <div className="rounded-xl bg-track p-4" role="status" aria-live="off">
      <div className="flex items-baseline justify-between gap-3"><p className="font-semibold">{arriving ? "Fetching the speech model" : one.label}</p><p className="font-mono text-lg tabular-nums">{Math.floor(share * 100)}%</p></div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-raised-2"><div className="h-full rounded-full bg-violet transition-[width] duration-500" style={{ width: `${Math.max(2, share * 100)}%` }} /></div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[13px] text-muted">{arriving ? `${formatBytes(arriving.done)} of ${formatBytes(arriving.total)}. Only this once.` : one.left !== null ? remaining(one.left) : one.label === "Listening" ? "You can use other tools meanwhile." : ""}</p>
        <Button size="sm" variant="ghost" onClick={cancel}><X /> {one.segments.length > 0 ? "Stop" : "Cancel"}</Button>
      </div>
    </div>
  );
}

function Keep({ id, one }: { id: string; one: Transcript }) {
  const signedIn = useAccount((state) => state.status === "signed-in");
  const keep = useTranscripts((state) => state.save);
  const [title, setTitle] = useState(one.title ?? `Transcript, ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`);
  const [state, setState] = useState<"idle" | "busy" | string>("idle");
  if (!signedIn) return <p className="text-[13px] leading-relaxed text-muted"><Link href="/account" className="font-semibold text-violet-ink underline-offset-4 hover:underline">Sign in</Link> to keep transcripts on all your devices. Only the words are stored.</p>;
  async function submit() {
    setState("busy");
    try {
      await keep(id, title);
      setState("idle");
    } catch (problem) {
      setState(problem instanceof Error ? problem.message : "Not saved. Try again.");
    }
  }
  const upToDate = one.savedId !== null && one.fresh && title === one.title;
  return (
    <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <label className="block"><span className="mb-2 block text-[13px] font-medium text-muted">Title in your account</span><input value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} className="h-11 w-full rounded-xl border border-line-strong bg-canvas px-3.5 text-base focus:border-violet focus:outline-2 focus:outline-violet/50 sm:text-[15px]" /></label>
      <Button type="submit" className="mt-2 w-full" disabled={state === "busy" || upToDate || !title.trim()}>{state === "busy" ? <LoaderCircle className="animate-spin" /> : upToDate ? <Check /> : <BookmarkPlus strokeWidth={1.75} />}{upToDate ? "Kept in your account" : one.savedId ? "Save the changes" : "Keep in my account"}</Button>
      {state !== "idle" && state !== "busy" ? <p role="alert" className="mt-2 text-[13px] font-medium text-rose-ink">{state}</p> : null}
    </form>
  );
}

let summariesOn: boolean | null = null;
/** Asked once, when there is something to summarize. */
function useSummaries(wanted: boolean): boolean {
  const [on, setOn] = useState(summariesOn === true);
  useEffect(() => {
    if (!wanted) return;
    const ask = () => {
      if (summariesOn !== null || !navigator.onLine) return;
      fetch("/api/summary").then((response) => response.json() as Promise<{ ready?: boolean }>).then(({ ready }) => {
        summariesOn = ready === true;
        setOn(summariesOn);
      }).catch(() => undefined);
    };
    ask();
    window.addEventListener("online", ask);
    return () => window.removeEventListener("online", ask);
  }, [wanted]);
  return on;
}

/** Everything there is to do with a finished text. */
function Outcome({ id, one, name }: { id: string; one: Transcript; name: string }) {
  const summarize = useTranscripts((state) => state.summarize);
  const on = useSummaries(true);
  return (
    <>
      <div>
        <p className="mb-2 text-[13px] font-medium text-muted">Save as a file</p>
        <div className="grid grid-cols-3 gap-2">
          {EXPORTS.map(({ ending, name: what, type, make }) => (
            <button key={ending} type="button" onClick={() => save(new Blob([make(one.segments)], { type: `${type};charset=utf-8` }), `${safeName(name, "transcript")}.${ending}`)} aria-label={`Save as ${what}, .${ending}`} className="group rounded-xl border border-line-strong bg-track px-2 py-3 text-center transition-colors hover:border-violet hover:bg-violet/10">
              <Download className="mx-auto size-[18px] text-muted group-hover:text-violet-ink" strokeWidth={1.75} aria-hidden="true" />
              <span className="mt-2 block font-mono text-[13px] font-semibold">.{ending}</span><span className="mt-0.5 block text-[11.5px] text-muted">{what}</span>
            </button>
          ))}
        </div>
      </div>
      {on ? (
        <div className="border-t pt-6">
          <Button className="w-full" disabled={one.asking} onClick={() => void summarize(id)}>{one.asking ? <LoaderCircle className="animate-spin" /> : <Sparkles strokeWidth={1.75} />}{one.asking ? "Reading your transcript" : one.summary ? "Summarize again" : "Key points and tasks"}</Button>
          <p className="mt-2.5 text-[13px] leading-relaxed text-muted">Sends the words to Google Gemini, and only when you press this. The recording stays here.</p>
          {one.problem ? <p role="alert" className="mt-2 text-[13px] font-medium text-rose-ink">{one.problem}</p> : null}
        </div>
      ) : null}
      {cloudConfigured ? <div className="border-t pt-6"><Keep key={one.savedId ?? id} id={id} one={one} /></div> : null}
    </>
  );
}

function Summary({ text }: { text: string }) {
  const [copied, copy] = useCopy();
  return (
    <section aria-label="Summary" className="glass mt-5 rounded-2xl p-5 sm:p-7">
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold tracking-[-0.025em]">Written by Gemini from your transcript</h2><Button size="sm" variant="ghost" onClick={() => copy(text)}>{copied ? <Check /> : <ClipboardCopy />}{copied ? "Copied" : "Copy"}</Button></div>
      <div className="mt-4 max-w-[72ch] space-y-5 text-[15.5px] leading-relaxed">
        {text.split("\n\n").map((part) => {
          const [head, ...lines] = part.split("\n");
          return <div key={part}><h3 className="font-semibold text-violet-ink">{head}</h3>{lines[0]?.startsWith("- ") ? <ul className="mt-1.5 list-disc space-y-1.5 pl-5 marker:text-faint">{lines.map((line) => <li key={line}>{line.replace(/^- /, "")}</li>)}</ul> : <p className="mt-1.5">{lines.join(" ")}</p>}</div>;
        })}
      </div>
      <p className="mt-5 text-[13px] text-muted">It can be wrong. Check what matters against the recording.</p>
    </section>
  );
}

function Words({ id, one, time, playing, onSeek, empty }: { id: string; one: Transcript | undefined; time: number | null; playing: boolean; onSeek: ((time: number) => void) | null; empty: ReactNode }) {
  const correct = useTranscripts((state) => state.correct);
  const [editing, setEditing] = useState(false);
  const [copied, copy] = useCopy();
  const writing = one?.status === "working";
  if (!one || (one.segments.length === 0 && !writing)) return <>{empty}</>;
  const words = one.segments.reduce((sum, { text }) => sum + text.split(/\s+/).length, 0);
  return (
    <section aria-label="Transcript" className="glass mt-5 overflow-hidden rounded-2xl">
      <div className="flex min-h-14 items-center gap-2 border-b py-2 pr-2.5 pl-5 sm:pl-7">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{words > 0 ? <>{plural(words, "word")} <span className="font-normal text-muted">in {one.language === "id" ? "Indonesian" : "English"}</span></> : one.label}</p>
        {writing ? null : (
          <>
            <Button size="sm" variant="ghost" aria-pressed={editing} className={cn(editing && "bg-violet/15 text-ink")} onClick={() => setEditing(!editing)}>{editing ? <Check /> : <PencilLine />}<span className="max-[420px]:sr-only">{editing ? "Done" : "Correct"}</span></Button>
            <Button size="sm" variant="ghost" onClick={() => copy(toPlain(one.segments))}>{copied ? <Check /> : <ClipboardCopy />}<span className="max-[420px]:sr-only">{copied ? "Copied" : "Copy"}</span></Button>
          </>
        )}
      </div>
      <Script segments={one.segments} time={time} playing={playing} writing={writing} editing={editing && !writing} onSeek={onSeek} onCorrect={(index, text) => correct(id, index, text)} />
    </section>
  );
}

function Listener({ entry, files, onPick }: { entry: TrayFile; files: readonly TrayFile[]; onPick: (id: string) => void }) {
  const one = useTranscripts((state) => state.all[entry.id]);
  const running = useTranscripts((state) => state.running);
  const start = useTranscripts((state) => state.start);
  const url = useBlobUrl(entry.file);
  const media = useMedia<HTMLVideoElement>();
  const [language, setLanguage] = useState<Language | "auto">("auto");
  const [model, setModel] = useState<Model>("base");
  const [speed, setSpeed] = useState(1);
  const [size, setSize] = useState<Awaited<ReturnType<typeof modelStatus>> | null>(null);
  const status = one?.status;
  useEffect(() => {
    let current = true;
    void modelStatus(model).then((found) => current && setSize(found));
    return () => {
      current = false;
    };
  }, [model, status]);
  const playable = entry.probe?.playable !== false;
  const seek = (time: number) => {
    media.seek(time);
    media.element?.play().catch(() => undefined);
  };
  const finished = one && one.segments.length > 0 && status !== "working";
  return (
    <ToolFrame
      settings={
        <>
          {status === "working" ? <Working one={one!} /> : (
            <>
              {finished ? <Outcome id={entry.id} one={one} name={baseName(entry.file.name)} /> : null}
              {status === "stopped" ? <p className="text-[13px] text-muted">Stopped at {clock(one?.segments.at(-1)?.end ?? 0)}. This is what was written until then.</p> : null}
              {status === "failed" ? <p role="alert" className="rounded-xl bg-rose/10 p-4 text-sm leading-relaxed text-rose-ink">{one?.message}</p> : null}
              <div className={cn("space-y-6", finished && "border-t pt-6")}>
                <Segmented label="Spoken language" value={language} onChange={setLanguage} options={[{ value: "auto", label: "Find it" }, { value: "id", label: "Indonesian" }, { value: "en", label: "English" }]} />
                <Segmented label="Listening" value={model} onChange={setModel} options={[{ value: "base", label: "Careful" }, { value: "tiny", label: "Quick" }]} />
                <p className="-mt-3 text-[13px] leading-relaxed text-muted">{model === "base" ? "Understands Indonesian much better." : "Twice as fast. Good for clear English, rough for Indonesian."}</p>
                <div>
                  <Button variant={finished ? "secondary" : "primary"} size="lg" className="w-full" disabled={running !== null || entry.probe === null} onClick={() => void start(entry, model, language)}>{finished ? "Write it again" : "Write it down"}</Button>
                  {running && running !== entry.id ? <p className="mt-3 text-center text-[13px] text-muted">Another recording is being written down.</p> : size && !size.kept && !finished ? <p className="mt-3 text-center text-xs leading-relaxed text-faint">The first time, this fetches the speech model: {Math.round(size.bytes / 1_000_000)} MB before compression. After that it works offline.</p> : null}
                </div>
              </div>
            </>
          )}
        </>
      }
    >
      <Chooser files={files} value={entry.id} onChange={onPick} kinds={["audio", "video"]} />
      <Recording entry={entry} url={url} media={media} segments={one?.segments ?? []} speed={speed} onSpeed={setSpeed} />
      {one?.summary ? <Summary text={one.summary} /> : null}
      <Words
        key={entry.id}
        id={entry.id}
        one={one}
        time={playable ? media.time : null}
        playing={media.playing}
        onSeek={playable ? seek : null}
        empty={<p className="mt-8 max-w-[58ch] text-[15px] leading-relaxed text-muted">The words appear here while the model listens. Click any sentence to hear it again, correct what was misheard, and save it as text or subtitles.</p>}
      />
    </ToolFrame>
  );
}

/** A transcript from the account. The recording was never stored, so there is only text. */
function FromAccount() {
  const one = useTranscripts((state) => state.all[SAVED]);
  if (!one) return null;
  return (
    <ToolFrame settings={<Outcome id={SAVED} one={one} name={one.title ?? "Transcript"} />}>
      <p className="text-xl font-bold tracking-[-0.03em]">{one.title}</p>
      <p className="mt-1 text-sm text-muted">{clock(one.duration)} of sound. The recording itself was never stored.</p>
      {one.summary ? <Summary text={one.summary} /> : null}
      <Words id={SAVED} one={one} time={null} playing={false} onSeek={null} empty={null} />
    </ToolFrame>
  );
}

/** Opens the transcript that the address asks for. */
function useSavedFromAddress(): "none" | "loading" | "open" | string {
  const [state, setState] = useState<"none" | "loading" | "open" | string>("none");
  const signedIn = useAccount((account) => account.status);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("saved");
    if (!id) return;
    if (signedIn === "loading") return setState("loading");
    if (signedIn === "guest") return setState("Sign in to open your saved transcripts.");
    setState("loading");
    void (async () => {
      try {
        const { data, error } = await (await cloud()).from("deceng_media_transcripts").select("*").eq("id", id).maybeSingle();
        if (error) throw error;
        if (!data) return setState("This transcript isn't in your account any more.");
        useTranscripts.getState().openSaved(data);
        setState("open");
      } catch {
        setState("Your transcript couldn't be loaded. Check your connection and try again.");
      }
    })();
  }, [signedIn]);
  return state;
}

export default function TranscribeTool() {
  const files = useTray((state) => state.files).filter((entry) => entry.kind !== "image");
  const add = useTray((state) => state.add);
  const running = useTranscripts((state) => state.running);
  const saved = useSavedFromAddress();
  const [picked, setPicked] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  if (saved === "open") return <FromAccount />;
  if (saved === "loading") return <div className="grid min-h-[440px] place-items-center" role="status"><LoaderCircle className="size-6 animate-spin text-muted" aria-label="Opening your transcript" /></div>;
  // Coming back to the page shows the job that is running.
  const entry = files.find((file) => file.id === (picked ?? running)) ?? files.at(-1);
  if (entry) return <Listener key={entry.id} entry={entry} files={files} onPick={setPicked} />;
  async function example() {
    setFetching(true);
    try {
      const blob = await (await fetch("/example/ask-not.mp3")).blob();
      await add([new File([blob], "Example speech.mp3", { type: "audio/mpeg" })]);
    } finally {
      setFetching(false);
    }
  }
  return (
    <>
      {saved !== "none" ? <p role="alert" className="mt-6 rounded-xl bg-rose/10 p-4 text-sm text-rose-ink">{saved}</p> : null}
      <EmptyTool slug="transcribe">
        <Button variant="ghost" className="mt-2" disabled={fetching} onClick={() => void example()}><Volume2 strokeWidth={1.75} /> Try it with an example</Button>
      </EmptyTool>
    </>
  );
}
