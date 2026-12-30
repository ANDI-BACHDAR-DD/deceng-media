"use client";

import { MapPinOff, Mic } from "lucide-react";
import { motion, type Variants } from "framer-motion";
import type { ReactNode } from "react";
import { Scene } from "@/components/stage/scenes";
import { speech, Waveform } from "@/components/stage/waveform";
import type { ToolSlug } from "@/lib/tools";
import { cn, SPRING } from "@/lib/utils";

/** Small scenes that show what a tool does. "rest" tells the story in one picture, "active" plays it when somebody comes near. */
const move = (rest: Record<string, string | number>, active: Record<string, string | number>, delay = 0): Variants => ({ rest: { ...rest, transition: SPRING }, active: { ...active, transition: { ...SPRING, delay } } });

function Compress() {
  return (
    <div className="flex h-full flex-col justify-center gap-5 px-[7%]">
      {[["WhatsApp", "16 MB", 34], ["Email", "25 MB", 53], ["Portal", "10 MB", 21]].map(([label, limit, share], index) => (
        <div key={label}>
          <div className="mb-2 flex justify-between text-[13px]"><span className="font-medium text-muted">{label}</span><span className="font-mono tabular-nums">{limit}</span></div>
          <div className="relative h-3.5 rounded-full bg-track">
            <motion.div className="absolute inset-y-0 left-0 rounded-full bg-violet" variants={move({ width: index === 0 ? `${Number(share) - 2}%` : "88%" }, { width: `${Number(share) - 2}%` }, index * 0.07)} />
            <span className="absolute -inset-y-1 w-[2px] rounded-full bg-ink" style={{ left: `${share}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

const LINES = [["00:04", "Baik, energi kinetik naik empat kali lipat"], ["00:09", "kalau kecepatannya dua kali."], ["00:13", "Sekarang kita lihat contohnya."]] as const;
function Transcribe() {
  return (
    <div className="flex h-full flex-col justify-center gap-4 px-[6%]">
      <div className="relative h-14">
        <Waveform values={speech(110, 4)} className="absolute inset-0 size-full text-cyan-ink/35" />
        <motion.div className="absolute inset-0 overflow-hidden" variants={move({ clipPath: "inset(0 64% 0 0)" }, { clipPath: "inset(0 30% 0 0)" })}><Waveform values={speech(110, 4)} className="size-full text-cyan-ink" /></motion.div>
      </div>
      <ul className="space-y-1 text-[14px]">
        {LINES.map(([time, text], index) => (
          <motion.li key={time} className="flex gap-3 rounded-lg px-2.5 py-1.5" variants={move({ backgroundColor: index === 0 ? "rgb(6 182 212 / 0.16)" : "rgb(6 182 212 / 0)" }, { backgroundColor: index === 1 ? "rgb(6 182 212 / 0.16)" : "rgb(6 182 212 / 0)" })}>
            <span className="font-mono text-xs leading-5 text-cyan-ink tabular-nums">{time}</span><span className="truncate">{text}</span>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

function Trim() {
  return (
    <div className="grid h-full place-items-center px-[7%]">
      <div className="relative h-[84px] w-full overflow-hidden rounded-xl">
        <div className="flex h-full">{[0, 1, 2, 3, 4].map((index) => <Scene key={index} id="lecture" time={1 + index * 1.7} className="h-full min-w-0 flex-1" />)}</div>
        <motion.div className="absolute inset-y-0 left-0 bg-canvas/80" variants={move({ width: "14%" }, { width: "30%" })} />
        <motion.div className="absolute inset-y-0 right-0 bg-canvas/80" variants={move({ width: "24%" }, { width: "18%" }, 0.06)} />
        <motion.div className="absolute inset-y-0 rounded-[10px] border-[3px] border-violet" variants={{ rest: { left: "14%", right: "24%", transition: SPRING }, active: { left: "30%", right: "18%", transition: SPRING } }}>
          <span className="absolute inset-y-0 -left-px flex w-3 items-center justify-center bg-violet"><span className="h-5 w-[2px] rounded-full bg-white" /></span>
          <span className="absolute inset-y-0 -right-px flex w-3 items-center justify-center bg-violet"><span className="h-5 w-[2px] rounded-full bg-white" /></span>
        </motion.div>
      </div>
    </div>
  );
}

const CLEAN = speech(64, 7);
const NOISY = CLEAN.map((value, index) => Math.min(1, value * 0.8 + 0.3 + 0.12 * Math.sin(index * 2.7)));
function Audio() {
  return (
    <div className="grid h-full place-items-center px-[7%]">
      <div className="relative h-[92px] w-full">
        <motion.div className="absolute inset-0" variants={move({ clipPath: "inset(0 0% 0 50%)" }, { clipPath: "inset(0 0% 0 100%)" })}><Waveform values={NOISY} className="size-full text-faint" /></motion.div>
        <motion.div className="absolute inset-0" variants={move({ clipPath: "inset(0 50% 0 0%)" }, { clipPath: "inset(0 0% 0 0%)" })}><Waveform values={CLEAN} className="size-full text-cyan-ink" /></motion.div>
        <motion.span className="absolute -inset-y-2 w-[2px] rounded-full bg-ink" variants={move({ left: "50%", opacity: 1 }, { left: "100%", opacity: 0 })} />
      </div>
    </div>
  );
}

function Recorder() {
  return (
    <div className="grid h-full place-items-center">
      <div className="relative w-[76%]">
        <Scene id="demo" time={5.5} className="aspect-video w-full rounded-xl shadow-glass" />
        <div className="absolute -bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full bg-[#0f131d] py-2 pr-4 pl-3 text-white shadow-float">
          <motion.span className="size-3 rounded-full bg-rose" variants={{ rest: { scale: 1 }, active: { scale: [1, 1.35, 1], transition: { duration: 1.1, repeat: Infinity } } }} />
          <span className="font-mono text-xs tabular-nums">02:47</span>
          <Mic className="size-3.5 text-white/60" aria-hidden="true" />
          <span className="flex h-4 items-center gap-[3px]" aria-hidden="true">{[0.5, 0.9, 0.6, 1, 0.45, 0.75].map((height, index) => <motion.span key={index} className="w-[3px] origin-center rounded-full bg-cyan" style={{ height: 16 * height }} variants={{ rest: { scaleY: 1 }, active: { scaleY: [1, 0.35, 1.1, 0.6, 1], transition: { duration: 0.9, repeat: Infinity, delay: index * 0.08 } } }} />)}</span>
        </div>
      </div>
    </div>
  );
}

function PasFoto() {
  const card = "absolute aspect-[3/4] h-[86%] overflow-hidden rounded-[5px] border-[5px] border-white shadow-glass";
  return (
    <div className="relative grid h-full place-items-center">
      {([[0.5, "left-[13%]", { x: 0, rotate: -9 }, { x: -14, rotate: -13 }], [3.5, "left-1/2 -ml-[60px] z-10", { y: 0, rotate: 0 }, { y: -7, rotate: 0 }], [6.99, "right-[13%]", { x: 0, rotate: 9 }, { x: 14, rotate: 13 }]] as const).map(([time, place, rest, active]) => (
        <motion.div key={time} className={cn(card, place)} variants={move(rest, active)}>
          {/* The middle of the scene, without its crop marks. */}
          <Scene id="portrait" time={time === 6.99 ? 5.3 : time} className="absolute top-0 left-1/2 h-full w-[240%] -translate-x-1/2" />
        </motion.div>
      ))}
    </div>
  );
}

function Batch() {
  const looks = ["linear-gradient(160deg,#f9a8d4,#be185d)", "linear-gradient(160deg,#fcd34d,#b45309)", "linear-gradient(160deg,#a5f3fc,#0e7490)", "linear-gradient(160deg,#ddd6fe,#6d28d9)", "linear-gradient(160deg,#bbf7d0,#047857)", "linear-gradient(160deg,#fecaca,#b91c1c)"];
  return (
    <div className="grid h-full place-items-center px-[8%]">
      <div className="grid w-full max-w-[330px] grid-cols-3 gap-2.5">
        {looks.map((background, index) => (
          <motion.div key={background} className="relative aspect-[4/3] overflow-hidden rounded-lg" style={{ background }} variants={move({ scale: 1 }, { scale: 0.93 }, index * 0.03)}>
            <svg viewBox="0 0 40 30" className="size-full" aria-hidden="true"><path d={["M14 23V12h12v11Zm3-11a3 3 0 0 1 6 0", "M11 23h18l-2-12H13Z", "M20 7c5 5 7 8 7 11a7 7 0 0 1-14 0c0-3 2-6 7-11Z", "M10 21c2-6 8-3 11-8 3 5 8 4 9 8Z", "M15 23V11l5-4 5 4v12Z", "M12 13h16l-3 10H15Z"][index]} fill="#fff" fillOpacity=".9" /></svg>
            <motion.span className="absolute right-1 bottom-1 rounded bg-black/65 px-1 font-mono text-[9.5px] leading-4 text-white" variants={move({ opacity: index % 2 === 0 ? 1 : 0 }, { opacity: 1 }, index * 0.04)}>WebP</motion.span>
            <motion.span className="absolute top-1 left-1 grid size-5 place-items-center rounded-full bg-black/65 text-white" variants={move({ opacity: index === 1 || index === 3 ? 1 : 0 }, { opacity: 1 }, index * 0.04)}><MapPinOff className="size-3" aria-hidden="true" /></motion.span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

const PICTURES: Record<ToolSlug, () => ReactNode> = { "compress-video": Compress, transcribe: Transcribe, "trim-merge": Trim, "audio-studio": Audio, recorder: Recorder, "background-remover": PasFoto, "image-batch": Batch };

export function Vignette({ slug }: { slug: ToolSlug }) {
  const Picture = PICTURES[slug];
  return <div className="size-full" aria-hidden="true"><Picture /></div>;
}
