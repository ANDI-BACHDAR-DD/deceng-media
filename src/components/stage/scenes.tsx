import type { ReactNode } from "react";
import type { Span } from "@/lib/media/timeline";

/** The example on the timeline of an empty studio. Every scene is a drawing of its own moment, so scrubbing really moves it. */
export interface Sample extends Span {
  name: string;
  kind: "video" | "image";
  frames: number;
  words: readonly { at: number; text: string }[];
  /** The same words in the pieces that a transcript has: from, to and what is said. */
  lines: readonly (readonly [number, number, string])[];
  /** The light that the picture throws into the room. */
  glow: (time: number) => string;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
/** 0 before `from`, 1 after `to`, and smooth between them. */
const ease = (time: number, from: number, to: number) => {
  const x = clamp((time - from) / (to - from));
  return x * x * (3 - 2 * x);
};
const RED = "#db1514";
const BLUE = "#0090ff";

export const SAMPLES: readonly Sample[] = [
  {
    id: "lecture",
    name: "Kuliah fisika.mp4",
    kind: "video",
    duration: 10,
    frames: 6,
    words: [[0.6, "Baik,"], [1.2, "energi"], [1.7, "kinetik"], [2.5, "naik"], [3, "empat"], [3.5, "kali"], [4.1, "lipat"], [5.4, "kalau"], [5.8, "kecepatannya"], [6.9, "dua"], [7.3, "kali."]].map(([at, text]) => ({ at: Number(at), text: String(text) })),
    lines: [[0.5, 5, "Baik, energi kinetik naik empat kali lipat"], [5.3, 9.5, "kalau kecepatannya dua kali."]],
    glow: () => "#8f7bff",
  },
  {
    id: "demo",
    name: "Demo aplikasi.webm",
    kind: "video",
    duration: 7,
    frames: 4,
    words: [[0.5, "Laporannya"], [1.3, "terbuka"], [2, "di"], [2.2, "sini,"], [3.4, "lalu"], [3.8, "tekan"], [4.3, "simpan."]].map(([at, text]) => ({ at: Number(at), text: String(text) })),
    lines: [[0.4, 3.7, "Laporannya terbuka di sini,"], [3.9, 6.6, "lalu tekan simpan."]],
    glow: () => "#12b9da",
  },
  {
    id: "portrait",
    name: "Pas foto.jpg",
    kind: "image",
    duration: 7,
    frames: 4,
    words: [],
    lines: [],
    glow: (time) => (time < 2 ? "#6f9c8f" : time < 4.6 ? RED : BLUE),
  },
];

function Lecture({ time }: { time: number }) {
  const drawn = ease(time, 0.8, 7.5);
  const x = 150 + drawn * 86;
  const y = 108 - drawn * drawn * 66;
  return (
    <>
      <rect width="320" height="180" fill="#120f24" />
      <path d="M0 0h320v180H0Z" fill="url(#hall)" />
      <rect x="66" y="16" width="188" height="106" rx="2" fill="#efeaff" />
      <text x="80" y="36" fontSize="11.5" fontWeight="700" fill="#271a55" fontFamily="var(--font-sans)">Energi kinetik</text>
      <text x="80" y="54" fontSize="13" fill="#271a55" fontFamily="var(--font-mono)">E = ½mv²</text>
      <path d="M150 38v70h94" fill="none" stroke="#271a55" strokeOpacity=".45" strokeWidth="1.2" />
      <path d="M150 108Q193 108 236 42" pathLength="1" fill="none" stroke="#7c3aed" strokeWidth="3" strokeLinecap="round" strokeDasharray="1" strokeDashoffset={1 - drawn} />
      <circle cx={x} cy={y} r="4" fill="#06b6d4" />
      <g fill="#090712">
        <path d={`M262 180v-46c0-9 5-14 12-15l${-20 - ease(time, 4, 5.5) * 4} ${-10 - ease(time, 4, 5.5) * 12} 3-5 26 11h9c11 1 16 8 16 18v47Z`} />
        <circle cx="284" cy="106" r="10.5" />
        {[14, 58, 101, 149, 196, 236].map((at, index) => <path key={at} d={`M${at - 24} 180c1-15 9-19 16-21a11 11 0 1 1 16 0c7 2 15 6 16 21Z`} transform={`translate(0 ${index % 2 === 0 ? 4 : 10})`} />)}
      </g>
    </>
  );
}

function Demo({ time }: { time: number }) {
  const go = ease(time, 3, 4.2);
  const pressed = time > 4.4 && time < 4.8;
  return (
    <>
      <rect width="320" height="180" fill="#062a36" />
      <path d="M0 0h320v180H0Z" fill="url(#desk)" />
      <rect x="38" y="20" width="244" height="142" rx="8" fill="#f4fbfd" />
      <path d="M38 28a8 8 0 0 1 8-8h40v142H46a8 8 0 0 1-8-8Z" fill="#d9eef3" />
      {[0, 1, 2, 3].map((row) => <rect key={row} x="48" y={40 + row * 15} width={row === 1 ? 28 : 22} height="5" rx="2.5" fill={row === 1 ? "#0e7490" : "#0e7490"} fillOpacity={row === 1 ? 1 : 0.35} />)}
      <rect x="98" y="33" width="66" height="7" rx="3.5" fill="#083344" />
      <rect x="98" y="46" width="104" height="4.5" rx="2.2" fill="#083344" fillOpacity=".3" />
      {[0.5, 0.72, 0.42, 0.9, 0.64, 1, 0.8].map((height, index) => {
        const grown = 62 * height * ease(time, 0.5 + index * 0.18, 1.7 + index * 0.18);
        return <rect key={index} x={100 + index * 24} y={134 - grown} width="15" height={grown} rx="2.5" fill={index === 5 ? "#8b5cf6" : "#06b6d4"} />;
      })}
      <rect x="236" y="30" width="34" height="14" rx="5" fill={time > 4.5 ? "#10b981" : "#0e7490"} transform={pressed ? "translate(.6 .6)" : undefined} />
      <path d={time > 4.5 ? "m248 37 3 3 6-6" : "M245 37h16"} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M0 0v13l3.4-3 2.2 5 2.6-1.1-2.2-4.9h4.6Z" fill="#0b0d14" stroke="#fff" strokeWidth="1" transform={`translate(${150 + go * 104} ${120 - go * 82})`} />
    </>
  );
}

function Portrait({ time }: { time: number }) {
  const red = ease(time, 1.7, 2.6) * 320;
  const blue = ease(time, 4.3, 5.2) * 320;
  return (
    <>
      <rect width="320" height="180" fill="#9db5a9" />
      <path d="M0 0h110v180H0Z" fill="#b8cabf" /><path d="M20 24h66v84H20Z" fill="#e8f0ea" /><path d="M53 24v84M20 66h66" stroke="#9db5a9" strokeWidth="3" />
      <path d="M258 180c-6-46 8-70 32-92-6 24-4 38 6 58 4-18 12-28 24-34v68Z" fill="#5f8674" />
      <rect width={red} height="180" fill={RED} />
      <rect width={blue} height="180" fill={BLUE} />
      {red > 0 && red < 320 ? <rect x={red - 1} width="2" height="180" fill="#fff" /> : null}
      {blue > 0 && blue < 320 ? <rect x={blue - 1} width="2" height="180" fill="#fff" /> : null}
      <path d="M96 180c1-30 14-40 38-46h52c24 6 37 16 38 46Z" fill="#1b2031" />
      <path d="M142 130h36l-18 40Z" fill="#f6f7fb" /><path d="m156 142 4-4 4 4-2 5 4 26-6 7-6-7 4-26Z" fill="#7c1d2e" />
      <path d="M147 106h26v26c-5 9-21 9-26 0Z" fill="#c98f6c" />
      <path d="M131 78c0-22 12-34 29-34s29 12 29 34c0 24-14 42-29 42s-29-18-29-42Z" fill="#dda37e" />
      <path d="M128 82c-5-30 9-49 33-49 23 0 36 17 31 48-2-14-6-20-12-26-12 6-30 7-42 3-6 6-8 13-10 24Z" fill="#171312" />
      <g opacity={ease(time, 5.4, 6)} fill="none" stroke="#fff" strokeWidth="2"><path d="M92 26V14h12M216 14h12v12M228 154v12h-12M104 166H92v-12" /></g>
      <rect x="0" y="0" width="92" height="180" fill="#000" fillOpacity={0.45 * ease(time, 5.4, 6)} /><rect x="228" y="0" width="92" height="180" fill="#000" fillOpacity={0.45 * ease(time, 5.4, 6)} />
    </>
  );
}

const DRAWINGS: Record<string, (props: { time: number }) => ReactNode> = { lecture: Lecture, demo: Demo, portrait: Portrait };

export function Scene({ id, time, className }: { id: string; time: number; className?: string }) {
  const Drawing = DRAWINGS[id];
  return (
    <svg viewBox="0 0 320 180" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="hall" cx=".5" cy=".38" r=".75"><stop offset="0" stopColor="#6d55d8" stopOpacity=".75" /><stop offset="1" stopColor="#120f24" stopOpacity="0" /></radialGradient>
        <linearGradient id="desk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0891b2" /><stop offset="1" stopColor="#073344" /></linearGradient>
      </defs>
      {Drawing ? <Drawing time={time} /> : null}
    </svg>
  );
}
