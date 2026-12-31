"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { useRun, type Result } from "@/hooks/use-run";
import { compressCommand, type Effort } from "@/lib/ffmpeg/commands";
import { EngineError, withEngine } from "@/lib/ffmpeg/engine";
import type { MediaInfo } from "@/lib/ffmpeg/info";
import { label, MB, planCompression, tighten, type Plan } from "@/lib/ffmpeg/plan";
import { formatBytes, savedPercent } from "@/lib/format";
import { clock } from "@/lib/media/time";
import { baseName, safeName } from "@/lib/save";
import { cn } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { useTray, type TrayFile } from "@/stores/tray";
import { RunPanel } from "../run-panel";
import { Chooser, EmptyTool, NameField, ToolFrame } from "../tool-frame";
import { Unseen } from "../unseen";
import { Compare } from "./compare";

const GOALS = [
  { value: "16", name: "WhatsApp", limit: 16 },
  { value: "25", name: "Email", limit: 25 },
  { value: "10", name: "Course portal", limit: 10 },
] as const;
type Goal = (typeof GOALS)[number]["value"] | "own";
interface Small extends Result {
  plan: Plan;
}

/** The weight of the file on a scale that ends at its old size, with the limit as a mark on it. */
function Scale({ from, to, limit, done }: { from: number; to: number | null; limit: number; done: boolean }) {
  const share = (bytes: number) => Math.min(100, (bytes / from) * 100);
  return (
    <div className="mt-7">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className={cn("text-3xl font-extrabold tracking-[-0.045em] tabular-nums sm:text-4xl", done && "text-faint line-through decoration-2")}>{formatBytes(from)}</p>
        {to !== null ? <p className="text-3xl font-extrabold tracking-[-0.045em] tabular-nums sm:text-4xl">{done ? "" : "about "}{formatBytes(to)}</p> : null}
        {done && to !== null ? <p className="ml-auto rounded-full bg-emerald/15 px-3.5 py-1.5 text-sm font-bold text-emerald-ink tabular-nums">Saved {savedPercent(from, to)}%</p> : null}
      </div>
      <div className="relative mt-4 h-4 rounded-full bg-track" aria-hidden="true">
        <motion.div className={cn("absolute inset-y-0 left-0 rounded-full transition-colors duration-500", done ? "bg-emerald" : "bg-violet")} initial={false} animate={{ width: `${Math.max(1.2, done && to !== null ? share(to) : 100)}%` }} transition={{ type: "spring", stiffness: 90, damping: 20 }} />
        {limit < from ? <span className="absolute -inset-y-1.5 w-[2px] rounded-full bg-ink" style={{ left: `${share(limit)}%` }} /> : null}
      </div>
    </div>
  );
}

function Compressor({ entry, files, onPick }: { entry: TrayFile; files: readonly TrayFile[]; onPick: (id: string) => void }) {
  const { file, probe } = entry;
  const log = useAccount((state) => state.log);
  const [goal, setGoal] = useState<Goal>("16");
  const [own, setOwn] = useState("12");
  const [effort, setEffort] = useState<Effort>("quick");
  const [name, setName] = useState(`${baseName(file.name)} small`);
  const [info, setInfo] = useState<MediaInfo | null>(null);
  const { state, run, cancel, reset } = useRun<Small>();

  const megabytes = goal === "own" ? Number(own.replace(",", ".")) : Number(goal);
  const valid = Number.isFinite(megabytes) && megabytes >= 0.5 && megabytes <= 4000;
  const limit = Math.round((valid ? megabytes : 16) * MB);
  const duration = info?.duration || probe?.duration || 0;
  const verdict = useMemo(() => {
    const [width, height] = [info?.video?.width ?? probe?.width ?? 0, info?.video?.height ?? probe?.height ?? 0];
    if (!valid || (file.size > limit && (duration <= 0 || width <= 0))) return null;
    return planCompression({ bytes: file.size, duration, width, height, fps: info?.video?.fps ?? 30, hasAudio: info ? info.audio !== null : true }, limit);
  }, [duration, file.size, info, limit, valid, probe]);
  useEffect(reset, [limit, effort, reset]);

  const start = () =>
    run((signal, report) =>
      withEngine([file], signal, async (work) => {
        const input = work.inputs[0]!;
        const found = await work.probe(input);
        setInfo(found);
        if (!found.video || !(found.duration > 0)) throw new EngineError("failed");
        const exact = planCompression({ bytes: file.size, duration: found.duration, ...found.video, hasAudio: found.audio !== null }, limit);
        if (exact.kind === "small-enough") throw new Error("This video is under the limit already. Send it as it is.");
        if (exact.kind === "too-long") throw new Error(`At this length, ${formatBytes(limit)} would leave nothing to see. Choose at least ${Math.ceil(exact.smallest / MB)} MB, or trim the video to ${clock(exact.longest)}.`);
        const output = work.output("small.mp4");
        let { plan } = exact;
        for (let round = 1; ; round += 1) {
          await work.run(compressCommand(input, output, plan, found, effort), found.duration, (share) => report(round === 1 ? "Compressing" : "Fitting it under the limit", share));
          const blob = await work.take(output, "video/mp4");
          if (blob.size <= limit) return { blob, name: `${safeName(name, "video")}.mp4`, plan };
          // The rate lands within a few percent. When it lands above the limit, once more with that much less.
          if (round === 3) throw new Error("This video resists: it stayed over the limit three times. Choose a slightly larger limit.");
          plan = tighten(plan, blob.size, limit);
        }
      }),
    ).then((result) => result && void log("COMPRESS_VIDEO", 1, file.size, result.blob.size));

  const result = state.status === "done" ? state.result : null;
  const plan = result?.plan ?? (verdict?.kind === "ready" ? verdict.plan : null);
  return (
    <ToolFrame
      settings={
        <>
          <div>
            <p id="goal" className="mb-2.5 text-[13px] font-medium text-muted">Where does it go?</p>
            <div role="radiogroup" aria-labelledby="goal" className="grid grid-cols-2 gap-2">
              {GOALS.map((one) => (
                <button key={one.value} type="button" role="radio" aria-checked={goal === one.value} onClick={() => setGoal(one.value)} className={cn("rounded-xl border p-3.5 text-left transition-colors", goal === one.value ? "border-violet bg-violet/14" : "border-line-strong hover:bg-track")}>
                  <span className="block text-sm font-semibold">{one.name}</span><span className="mt-0.5 block font-mono text-[13px] text-muted">under {one.limit} MB</span>
                </button>
              ))}
              <div className={cn("rounded-xl border p-3.5 transition-colors", goal === "own" ? "border-violet bg-violet/14" : "border-line-strong")}>
                <label htmlFor="own-limit" className="block text-sm font-semibold">Your limit</label>
                <span className="mt-0.5 flex items-baseline gap-1.5 font-mono text-[13px] text-muted"><input id="own-limit" inputMode="decimal" value={own} aria-invalid={goal === "own" && !valid} onFocus={() => setGoal("own")} onChange={(event) => setOwn(event.target.value)} className="w-14 border-b border-line-strong bg-transparent text-base text-ink outline-none focus:border-violet sm:text-[13px]" /> MB</span>
              </div>
            </div>
            {goal === "own" && !valid ? <p role="alert" className="mt-2 text-[13px] font-medium text-rose-ink">Type a number from 0.5 to 4000.</p> : null}
          </div>
          <Segmented label="Encoding" value={effort} onChange={setEffort} options={[{ value: "quick", label: "Quick" }, { value: "sharp", label: "Sharper, slower" }]} />
          {plan ? (
            <dl className="grid grid-cols-3 gap-3 border-y py-4">
              {[["Picture", `${label(plan)}, ${Math.round(plan.fps)} fps`], ["Video", `${plan.videoKbps.toLocaleString("en-US")} kbps`], ["Sound", plan.audioKbps > 0 ? `${plan.audioKbps} kbps` : "none"]].map(([term, value]) => <div key={term}><dt className="text-xs text-faint">{term}</dt><dd className="mt-1 font-mono text-[13px] tabular-nums">{value}</dd></div>)}
            </dl>
          ) : null}
          {verdict?.kind === "small-enough" ? <p role="status" className="rounded-xl bg-emerald/10 p-4 text-sm leading-relaxed">This video is under {megabytes} MB already. Send it as it is, or choose a smaller limit.</p> : null}
          {verdict?.kind === "too-long" ? (
            <div role="status" className="rounded-xl bg-track p-4 text-sm leading-relaxed">
              <p>{clock(duration)} is too long for {megabytes} MB: there would be nothing left to see.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => { setOwn(String(Math.ceil(verdict.smallest / MB))); setGoal("own"); }}>Allow {Math.ceil(verdict.smallest / MB)} MB</Button>
                <Button size="sm" asChild><Link href="/tools/trim-merge">Trim it to {clock(verdict.longest)}</Link></Button>
              </div>
            </div>
          ) : null}
          <NameField value={name} onChange={setName} ending=".mp4" />
          <RunPanel action={result ? "Compress again" : valid ? `Compress to under ${megabytes} MB` : "Compress"} state={state} disabled={!valid || (verdict !== null && verdict.kind !== "ready") || probe === null} onRun={() => void start()} onCancel={cancel} />
          <p className="text-xs leading-relaxed text-faint">The place where a phone recorded the video is left out of the new file.</p>
        </>
      }
    >
      <Chooser files={files} value={entry.id} onChange={onPick} kinds={["video"]} />
      {probe?.playable === false && !result ? <Unseen /> : <Compare before={probe?.playable === false ? null : file} after={result?.blob ?? null} />}
      <Scale from={file.size} to={result?.blob.size ?? plan?.estimate ?? null} limit={limit} done={result !== null} />
    </ToolFrame>
  );
}

export default function CompressTool() {
  const files = useTray((state) => state.files).filter((entry) => entry.kind === "video");
  const [picked, setPicked] = useState<string | null>(null);
  const entry = files.find((file) => file.id === picked) ?? files.at(-1);
  return entry ? <Compressor key={entry.id} entry={entry} files={files} onPick={setPicked} /> : <EmptyTool slug="compress-video" />;
}
