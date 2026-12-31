import type { FileKind } from "./files";

export type ToolSlug = "compress-video" | "trim-merge" | "recorder" | "transcribe" | "audio-studio" | "background-remover" | "image-batch";
export type ToolGroup = "Video" | "Sound" | "Photo";

export interface Tool {
  slug: ToolSlug;
  name: string;
  /** One line for lists. */
  summary: string;
  /** For the page of the tool. */
  description: string;
  group: ToolGroup;
  accepts: readonly FileKind[];
  /** Words people type to find it, Indonesian ones included. */
  keywords: readonly string[];
}

export const TOOLS: readonly Tool[] = [
  {
    slug: "compress-video",
    name: "Compress video",
    summary: "Fit a video under the limit of WhatsApp, email or a portal",
    description: "Say how large the file may be. The bitrate and the resolution are worked out for you, so the result fits and stays as sharp as it can.",
    group: "Video",
    accepts: ["video"],
    keywords: ["shrink", "size", "whatsapp", "email", "gmail", "mb", "kompres", "kecilkan", "ukuran", "perkecil", "mp4"],
  },
  {
    slug: "trim-merge",
    name: "Trim, merge & speed",
    summary: "Cut a clip, join several, play faster, make a GIF",
    description: "Set the start and the end on a timeline, join clips, change the speed of a lecture, or save a short part as a GIF.",
    group: "Video",
    accepts: ["video", "audio"],
    keywords: ["cut", "join", "gif", "speed", "faster", "potong", "gabung", "percepat", "kecepatan"],
  },
  {
    slug: "recorder",
    name: "Record screen & voice",
    summary: "Capture a window, your screen or your microphone",
    description: "Record a presentation or a demo without installing anything, then trim or compress it right away.",
    group: "Video",
    accepts: [],
    keywords: ["screen", "capture", "microphone", "obs", "rekam", "layar", "suara", "presentasi", "demo"],
  },
  {
    slug: "transcribe",
    name: "Transcribe",
    summary: "Turn a lecture or meeting into text, in Indonesian or English",
    description: "Whisper listens on your own device and writes down what is said. Click a sentence to hear it again.",
    group: "Sound",
    accepts: ["audio", "video"],
    keywords: ["whisper", "subtitle", "srt", "vtt", "text", "lecture", "meeting", "transkrip", "transkripsi", "kuliah", "rapat", "notulen"],
  },
  {
    slug: "audio-studio",
    name: "Extract & clean audio",
    summary: "Take the sound out of a video and calm the noise",
    description: "Save the sound of a video as MP3 or WAV. Fans, air conditioning and traffic step back, and voices come to an even level.",
    group: "Sound",
    accepts: ["video", "audio"],
    keywords: ["mp3", "wav", "noise", "voice", "podcast", "loudness", "jernihkan", "bising", "ekstrak", "suara"],
  },
  {
    slug: "background-remover",
    name: "Background & pas foto",
    summary: "Remove a background, or make a red or blue 3×4 photo",
    description: "Cut out a person or a product on your own device. Put an official red or blue behind a portrait, and crop it to 2×3, 3×4 or 4×6.",
    group: "Photo",
    accepts: ["image"],
    keywords: ["background", "remove", "passport", "portrait", "transparent", "png", "3x4", "4x6", "latar", "hapus", "merah", "biru", "cpns", "produk", "umkm"],
  },
  {
    slug: "image-batch",
    name: "Batch images",
    summary: "Convert and shrink up to 50 photos, without their location",
    description: "Turn a folder of photos into light WebP, AVIF, JPG or PNG files. The place, time and camera inside them are removed.",
    group: "Photo",
    accepts: ["image"],
    keywords: ["convert", "webp", "avif", "jpg", "png", "resize", "exif", "gps", "location", "privacy", "konversi", "massal", "lokasi", "produk", "umkm"],
  },
];

export const TOOL_GROUPS: readonly ToolGroup[] = ["Video", "Sound", "Photo"];

export function toolBySlug(slug: string): Tool | undefined {
  return TOOLS.find((tool) => tool.slug === slug);
}

/**
 * How well a tool answers a search, from 0 to 1. Every typed word has to begin a word of the name or of the keywords.
 * Looser matching finds tools whose letters only happen to be in there somewhere.
 */
export function matchScore(name: string, query: string, keywords: readonly string[] = []): number {
  const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const typed = words(query);
  if (typed.length === 0) return 1;
  const inName = words(name);
  const inKeywords = keywords.flatMap(words);
  let score = 1;
  for (const word of typed) {
    if (inName.some((candidate) => candidate.startsWith(word))) continue;
    if (!inKeywords.some((candidate) => candidate.startsWith(word))) return 0;
    score = 0.6;
  }
  return score;
}

/** The tools for the files in the tray. Those that can take most kinds of them come first. */
export function toolsFor(kinds: readonly FileKind[]): Tool[] {
  const present = [...new Set(kinds)];
  const score = (tool: Tool) => present.filter((kind) => tool.accepts.includes(kind)).length;
  return TOOLS.filter((tool) => score(tool) > 0).sort((a, b) => score(b) - score(a));
}
