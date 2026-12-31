"use client";

import { AudioLines, Captions, Download, LoaderCircle, Mic, MonitorSpeaker, MonitorUp, Pause, Play, RotateCcw, Scissors, Share2, Shrink, Square, Trash2, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { RoomLight } from "@/components/stage/viewer";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { SwitchField } from "@/components/ui/switch";
import { Twice } from "@/components/ui/twice";
import { useBlobUrl } from "@/hooks/use-blob-url";
import { useMedia } from "@/hooks/use-media";
import { formatBytes } from "@/lib/format";
import { clock } from "@/lib/media/time";
import { formatsFor, type Container, type Mode, type Quality } from "@/lib/recorder/formats";
import type { Session } from "@/lib/recorder/session";
import { baseName, canShare, safeName, save, share } from "@/lib/save";
import type { ToolSlug } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { useRecorder, type Take } from "@/stores/recorder";
import { useTray } from "@/stores/tray";
import { NameField, ToolFrame } from "../tool-frame";
import { Transport } from "../transport";
import { Tape, useElapsed, useSilence } from "./meters";

const SCREEN = "relative grid aspect-video place-items-center overflow-hidden rounded-2xl bg-[radial-gradient(circle_at_50%_130%,#4c1024,#07060a_68%)] text-white shadow-[var(--screen-shadow),0_0_0_1px_rgb(255_255_255/0.14)]";
const CONTAINER: Record<Container, string> = { mp4: "MP4", webm: "WebM", mp3: "MP3" };

function Preview({ session }: { session: Session }) {
  const video = useRef<HTMLVideoElement>(null);
  const [element, setElement] = useState<HTMLVideoElement | null>(null);
  const seconds = useElapsed(session);
  useEffect(() => {
    if (video.current) video.current.srcObject = session.preview;
    setElement(video.current);
  }, [session]);
  // A picture of the whole screen would show itself in itself, without end.
  const plain = !session.preview || session.wholeScreen;
  return (
    <>
      <RoomLight color={plain ? "#f43f5e" : null} source={element} time={seconds} />
      <div className={SCREEN}>
        {plain ? null : <video ref={video} autoPlay muted playsInline className="absolute inset-0 size-full object-contain" aria-label="What is being recorded" />}
        {plain ? (
          <div className="w-full px-[8%] text-center">
            {session.sources[0] ? <Tape session={session} source={session.sources[0]} live className="h-28 w-full text-rose" /> : <MonitorUp className="mx-auto size-12 text-white/60" strokeWidth={1.25} aria-hidden="true" />}
            {session.wholeScreen ? <p className="mt-4 text-sm text-white/70">Your whole screen is being recorded. Go where you need to.</p> : null}
          </div>
        ) : null}
      </div>
    </>
  );
}

function Idle({ busy, mode, onStart }: { busy: boolean; mode: Mode; onStart: () => void }) {
  return (
    <div className={cn(SCREEN, "max-sm:aspect-[4/3]")}>
      <div className="px-4 text-center">
        <button type="button" onClick={onStart} disabled={busy} className="group relative mx-auto grid size-[84px] sm:size-[104px] place-items-center rounded-full border-2 border-white/35 transition-[scale,border-color] hover:border-white/70 active:scale-95 disabled:opacity-60" aria-label={mode === "screen" ? "Choose a screen and record" : "Record your voice"}>
          <span className="grid size-[66px] place-items-center rounded-full bg-rose sm:size-[84px] shadow-[0_0_60px_rgb(244_63_94/0.55)] transition-[scale] group-hover:scale-[1.04]">{busy ? <LoaderCircle className="size-8 animate-spin" /> : mode === "screen" ? <MonitorUp className="size-8" strokeWidth={1.75} /> : <Mic className="size-8" strokeWidth={1.75} />}</span>
        </button>
        <p className="mt-4 text-base font-bold sm:mt-6 sm:text-lg tracking-[-0.02em]">{busy ? "Your browser is asking" : mode === "screen" ? "Record a screen, a window or a tab" : "Record your voice"}</p>
        <p className="mt-1 text-sm text-white/65">{busy ? "Choose what to share and allow the microphone." : "It begins after a countdown of three."}</p>
      </div>
    </div>
  );
}

function Controls({ session }: { session: Session }) {
  const { phase, pause, resume, stop, discard } = useRecorder();
  const seconds = useElapsed(session);
  const running = phase.is === "recording";
  const silent = useSilence(session, running);
  const counting = phase.is === "counting";
  return (
    <>
      <div>
        <p className="flex items-center gap-2.5 text-sm font-semibold" role="status"><span className={cn("size-3 rounded-full", running ? "animate-pulse bg-rose" : "bg-line-strong")} aria-hidden="true" />{counting ? "Get ready" : phase.is === "paused" ? "Paused" : phase.is === "finishing" ? "Putting the file in order" : "Recording"}</p>
        <p className="mt-2 font-mono text-[52px] leading-none font-semibold tracking-[-0.05em] tabular-nums">{counting ? phase.left : clock(seconds)}</p>
        <p className="mt-3 text-[13px] text-muted">{counting ? "Bring the right window to the front." : `${formatBytes(session.size)} in this tab, and nowhere else`}</p>
      </div>
      <div className="space-y-4 border-t pt-5">
        {session.sources.map((source) => (
          <div key={source} className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-3">
            <p className="flex items-center gap-2 text-[13px] text-muted">{source === "microphone" ? <Mic className="size-4" strokeWidth={1.75} aria-hidden="true" /> : <MonitorSpeaker className="size-4" strokeWidth={1.75} aria-hidden="true" />}{source === "microphone" ? "Microphone" : "Computer"}</p>
            <Tape session={session} source={source} live={phase.is !== "paused"} className={cn("h-9 w-full", source === "microphone" ? "text-rose-ink" : "text-cyan-ink")} />
          </div>
        ))}
        {session.sources.length === 0 ? <p className="text-[13px] text-muted">Without sound.</p> : null}
        {session.wishes.mode === "screen" && session.wishes.computerSound && !session.sources.includes("computer") ? <p className="text-[13px] leading-relaxed text-muted">The sound of the computer isn&apos;t shared. Browsers ask for it with a switch in the window where you choose a tab or a screen.</p> : null}
        {silent ? <p role="alert" className="rounded-xl bg-rose/10 p-3.5 text-[13px] leading-relaxed text-rose-ink">Your microphone hears nothing. Check that it isn&apos;t muted.</p> : null}
      </div>
      <div className="flex gap-2">
        {phase.is === "finishing" ? <Button size="lg" className="w-full" disabled><LoaderCircle className="animate-spin" /> Almost done</Button> : counting ? <Button size="lg" className="w-full" onClick={discard}>Cancel</Button> : (
          <>
            <Button size="lg" className="flex-1" onClick={running ? pause : resume}>{running ? <Pause strokeWidth={2} /> : <Play strokeWidth={2} />}{running ? "Pause" : "Go on"}</Button>
            <Button size="lg" variant="ink" className="flex-1" onClick={() => void stop()}><Square fill="currentColor" strokeWidth={0} className="size-4!" /> Stop</Button>
          </>
        )}
      </div>
    </>
  );
}

const NEXT: { slug: ToolSlug; label: string; icon: LucideIcon; only?: Mode }[] = [
  { slug: "trim-merge", label: "Trim it", icon: Scissors },
  { slug: "compress-video", label: "Compress it", icon: Shrink, only: "screen" },
  { slug: "audio-studio", label: "Clear the voice", icon: AudioLines, only: "voice" },
  { slug: "transcribe", label: "Write it down", icon: Captions },
];

function Finished({ take }: { take: Take }) {
  const router = useRouter();
  const add = useTray((state) => state.add);
  const discard = useRecorder((state) => state.discard);
  const url = useBlobUrl(take.file);
  const media = useMedia<HTMLVideoElement>();
  const [name, setName] = useState(baseName(take.file.name));
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState(false);
  const voice = take.file.type.startsWith("audio/");
  const ending = take.file.name.slice(take.file.name.lastIndexOf("."));
  const file = () => new File([take.file], `${safeName(name, "Recording")}${ending}`, { type: take.file.type });
  const shareable = canShare(take.file, take.file.name);
  async function goOn(slug: ToolSlug) {
    setBusy(true);
    await add([file()]);
    router.push(`/tools/${slug}`);
  }
  return (
    <ToolFrame
      settings={
        <>
          <div><p className="text-lg font-bold tracking-[-0.025em]">Your recording is ready</p><p className="mt-1 font-mono text-[13px] text-muted tabular-nums">{clock(take.seconds)}, {formatBytes(take.file.size)}</p></div>
          {take.note ? <p className="text-[13px] leading-relaxed text-muted">{take.note}</p> : null}
          <NameField value={name} onChange={setName} ending={ending} />
          <div className="flex gap-2">
            <Button size="lg" variant="primary" className="flex-1" onClick={() => { save(take.file, file().name); setKept(true); }}><Download /> Save</Button>
            {shareable ? <Button size="lg" className="flex-1" onClick={() => { void share(take.file, file().name); setKept(true); }}><Share2 /> Share</Button> : null}
          </div>
          <div className="border-t pt-5">
            <p className="mb-2.5 text-[13px] font-medium text-muted">Go on with it</p>
            <div className="space-y-2">{NEXT.filter(({ only }) => !only || only === (voice ? "voice" : "screen")).map(({ slug, label, icon: Icon }) => <Button key={slug} className="w-full justify-start" disabled={busy} onClick={() => void goOn(slug)}><Icon strokeWidth={1.75} className="text-violet-ink" /> {label}</Button>)}</div>
          </div>
          <div className="flex gap-2 border-t pt-5"><Twice variant="ghost" className="flex-1" sure={!kept} ask="Delete this one?" onConfirm={discard}><RotateCcw strokeWidth={1.75} /> Record another</Twice></div>
        </>
      }
    >
      <div className="screen">
        <RoomLight color={voice ? "#f43f5e" : null} source={media.element} time={media.time} />
        <div className={SCREEN}>
          {url ? <video ref={media.ref} src={url} playsInline preload="auto" onClick={media.toggle} aria-label="Your recording" className={cn("absolute inset-0 size-full object-contain", voice && "opacity-0")} /> : null}
          {voice ? <AudioLines className="pointer-events-none size-16 text-rose" strokeWidth={1.25} aria-hidden="true" /> : null}
        </div>
      </div>
      <Transport time={media.time} duration={media.duration || take.seconds} playing={media.playing} onToggle={media.toggle} onSeek={media.seek} />
    </ToolFrame>
  );
}

export default function RecorderTool() {
  const { phase, session, begin, discard } = useRecorder();
  const canShareScreen = typeof navigator.mediaDevices?.getDisplayMedia === "function";
  const canRecord = typeof MediaRecorder !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
  const [mode, setMode] = useState<Mode>(canShareScreen ? "screen" : "voice");
  const [microphone, setMicrophone] = useState(true);
  const [computerSound, setComputerSound] = useState(true);
  const [quality, setQuality] = useState<Quality>("1080");
  const [container, setContainer] = useState<Container | null>(null);
  if (!canRecord) return <p className="glass mt-8 rounded-2xl p-6 text-[15px]">This browser has no recorder. A current version of Chrome, Edge, Firefox or Safari has one.</p>;
  if (phase.is === "done") return <Finished key={phase.take.file.name} take={phase.take} />;
  const formats = formatsFor(mode, (type) => MediaRecorder.isTypeSupported(type));
  const format = formats.find((one) => one.container === container) ?? formats[0];
  const start = () => format && void begin({ mode, microphone, computerSound, quality, format });
  return (
    <ToolFrame
      settings={
        session ? <Controls session={session} /> : (
          <>
            <Segmented label="What to record" value={mode} onChange={setMode} options={canShareScreen ? [{ value: "screen", label: "Screen" }, { value: "voice", label: "Voice only" }] : [{ value: "voice", label: "Voice" }]} />
            {canShareScreen ? null : <p className="-mt-3 text-[13px] leading-relaxed text-muted">Phones don&apos;t let websites record the screen. On a computer you can.</p>}
            {mode === "screen" ? (
              <>
                <SwitchField label="Microphone" hint="Your voice, cleared of echo and hum." checked={microphone} onChange={setMicrophone} />
                <SwitchField label="Sound of the computer" hint="Safari and Firefox record the picture only. On a Mac, Chrome shares the sound of tabs." checked={computerSound} onChange={setComputerSound} />
                <Segmented label="Picture" value={quality} onChange={setQuality} options={[{ value: "1080", label: "1080p, sharp" }, { value: "720", label: "720p, light" }]} />
              </>
            ) : null}
            {formats.length > 1 ? <Segmented label="Save as" value={format?.container ?? null} onChange={setContainer} options={formats.map((one) => ({ value: one.container, label: mode === "voice" && one.container === "mp4" ? "M4A" : CONTAINER[one.container] }))} /> : null}
            {phase.is === "failed" ? <p role="alert" className="rounded-xl bg-rose/10 p-4 text-sm leading-relaxed text-rose-ink">{phase.message}</p> : null}
            <Button size="lg" variant="primary" className="w-full" disabled={phase.is === "asking" || !format} onClick={start}>{mode === "screen" ? "Choose a screen and record" : "Record"}</Button>
            <p className="text-center text-xs leading-relaxed text-faint">You can open other pages of the studio while it records.</p>
          </>
        )
      }
    >
      <div className="screen">{session ? <Preview session={session} /> : <Idle busy={phase.is === "asking"} mode={mode} onStart={start} />}</div>
      {session && phase.is !== "finishing" && phase.is !== "counting" ? <Twice variant="ghost" size="sm" className="mt-4" ask="Delete this recording?" onConfirm={discard}><Trash2 strokeWidth={1.75} /> Stop and delete</Twice> : null}
    </ToolFrame>
  );
}
