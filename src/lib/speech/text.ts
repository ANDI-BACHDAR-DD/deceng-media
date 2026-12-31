import type { Segment } from "@/lib/database.types";
import { clock } from "@/lib/media/time";

const TICK = 0.02;

export interface Reading {
  /** Tokens of each piece of speech, with its place in the window in seconds. */
  parts: { start: number; end: number; tokens: number[] }[];
  /** How much of the window has been heard completely. The next one begins there. */
  heard: number;
}

/**
 * Whisper writes moments between its words: <0.00> words <4.20><4.20> words <7.96>. Everything up to the last closed piece is sure.
 * A piece without an end was cut off by the edge of the window, so it is heard again from its beginning.
 */
export function readTokens(tokens: readonly number[], firstMoment: number, length: number): Reading {
  const parts: Reading["parts"] = [];
  let start: number | null = null;
  let words: number[] = [];
  let last = 0;
  let single = false;
  const at = (token: number) => Math.min(length, Math.round((token - firstMoment) * TICK * 100) / 100);
  for (const token of tokens) {
    if (token < firstMoment) {
      words.push(token);
      single = false;
      continue;
    }
    const moment = at(token);
    if (words.length > 0) {
      parts.push({ start: start ?? last, end: Math.max(moment, start ?? last), tokens: words });
      words = [];
      last = moment;
      start = null;
      single = true;
    } else {
      start = moment;
      single = false;
    }
  }
  if (words.length > 0) {
    // One long piece fills the window, or the only one has no end. Going back would hear the same thing forever.
    if (parts.length === 0) return { parts: [{ start: start ?? 0, end: length, tokens: words }], heard: length };
    return { parts, heard: Math.max(last, start ?? 0) };
  }
  return { parts, heard: parts.length === 0 || single ? length : last };
}

/**
 * Speech models sometimes get stuck and write the same words over and over. This finds a phrase of up to twelve words that comes at
 * least four times in a row, and leaves one of them.
 */
export function unloop(text: string): { text: string; looped: boolean } {
  const words = text.split(/\s+/).filter(Boolean);
  const plain = words.map((word) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));
  const out: string[] = [];
  let looped = false;
  for (let index = 0; index < words.length; ) {
    let skip = 0;
    for (let size = 1; size <= 12 && skip === 0; size += 1) {
      let times = 1;
      while (index + (times + 1) * size <= words.length && plain.slice(index, index + size).every((word, offset) => word === plain[index + times * size + offset])) times += 1;
      if (times >= 4) {
        out.push(...words.slice(index, index + size));
        skip = times * size;
      }
    }
    if (skip > 0) looped = true;
    else out.push(words[index]!);
    index += Math.max(1, skip);
  }
  return { text: out.join(" "), looped };
}

/** Joins pieces into paragraphs: a pause, or enough sentences, begins a new one. */
export function paragraphs(segments: readonly Segment[], pause = 1.6, most = 480): Segment[] {
  const out: Segment[] = [];
  for (const segment of segments) {
    const open = out.at(-1);
    const full = open && open.text.length >= most && /[.!?…]["”')]?$/.test(open.text);
    if (open && segment.start - open.end < pause && !full) {
      open.text = `${open.text} ${segment.text}`;
      open.end = segment.end;
    } else out.push({ ...segment });
  }
  return out;
}

const LINE = 42;

function wrap(words: readonly string[]): string[] {
  const lines: string[] = [];
  for (const word of words) {
    const line = lines.at(-1);
    if (line !== undefined && line.length + 1 + word.length <= LINE) lines[lines.length - 1] = `${line} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** Subtitles of at most two lines. A long piece is shared out over several, each as long on the screen as it has letters. */
export function cues(segments: readonly Segment[]): Segment[] {
  return segments.flatMap((segment) => {
    const lines = wrap(segment.text.split(/\s+/).filter(Boolean));
    if (lines.length === 0) return [];
    const blocks = Array.from({ length: Math.ceil(lines.length / 2) }, (_, index) => lines.slice(index * 2, index * 2 + 2).join("\n"));
    const letters = blocks.reduce((sum, block) => sum + block.length, 0);
    let at = segment.start;
    const end = Math.max(segment.end, segment.start + 0.3);
    return blocks.map((text) => {
      const start = at;
      at += ((end - segment.start) * text.length) / letters;
      return { start, end: at, text };
    });
  });
}

function stamp(seconds: number, mark: "," | "."): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(ms / 3_600_000))}:${two(Math.floor(ms / 60_000) % 60)}:${two(Math.floor(ms / 1000) % 60)}${mark}${String(ms % 1000).padStart(3, "0")}`;
}

export const toTxt = (segments: readonly Segment[]) => `${paragraphs(segments).map((part) => `[${clock(part.start)}] ${part.text}`).join("\n\n")}\n`;
export const toSrt = (segments: readonly Segment[]) => cues(segments).map((cue, index) => `${index + 1}\n${stamp(cue.start, ",")} --> ${stamp(cue.end, ",")}\n${cue.text}\n`).join("\n");
/** In VTT, "<" and "&" begin a command, and an arrow separates times. */
export const toVtt = (segments: readonly Segment[]) => `WEBVTT\n\n${cues(segments).map((cue) => `${stamp(cue.start, ".")} --> ${stamp(cue.end, ".")}\n${cue.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}\n`).join("\n")}`;

/** Only the words, for reading and for the summary. */
export const toPlain = (segments: readonly Segment[]) => paragraphs(segments).map((part) => part.text).join("\n\n");
