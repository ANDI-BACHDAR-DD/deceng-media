export type FileKind = "video" | "audio" | "image";

/** What the file pickers offer. Extensions as well as types: some systems know no type for MKV or M4A. */
export const ACCEPT: Record<FileKind, string> = {
  video: "video/*,.mp4,.mov,.m4v,.mkv,.webm,.avi",
  audio: "audio/*,.mp3,.wav,.m4a,.ogg,.opus,.flac,.aac",
  image: "image/jpeg,image/png,image/webp,image/avif,.jpg,.jpeg,.png,.webp,.avif",
};

export function acceptFor(kinds: readonly FileKind[]): string {
  return kinds.map((kind) => ACCEPT[kind]).join(",");
}

const text = (bytes: Uint8Array, from: number, length: number) => String.fromCharCode(...bytes.subarray(from, from + length));

/**
 * Tells what a file is from its first bytes, because names lie: voice notes arrive as "video.mp4", and photos as "file".
 * MP4 and WebM hold sound as well as pictures. Here they count as video, and are looked at again once the browser has opened them.
 */
export function kindOf(head: Uint8Array): FileKind | null {
  if (head.length < 4) return null;
  const four = text(head, 0, 4);
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image";
  if (four === "\x89PNG") return "image";
  if (four === "RIFF") return ({ WEBP: "image", WAVE: "audio", "AVI ": "video" } as const)[text(head, 8, 4)] ?? null;
  if (text(head, 4, 4) === "ftyp") {
    const brand = text(head, 8, 4);
    if (brand === "avif" || brand === "avis") return "image";
    // HEIC photos: browsers other than Safari can't open them.
    if (/^(hei|hev|mif1|msf1)/.test(brand)) return null;
    return /^(M4A|M4B|F4A)/.test(brand) ? "audio" : "video";
  }
  // Older QuickTime files begin without a brand.
  if (["moov", "mdat", "wide", "free"].includes(text(head, 4, 4))) return "video";
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "video";
  if (four === "OggS" || four === "fLaC" || text(head, 0, 3) === "ID3") return "audio";
  // The sync word of MP3 and AAC frames without a header before them.
  if (head[0] === 0xff && ((head[1] ?? 0) & 0xe0) === 0xe0 && (head[1] ?? 0) !== 0xff) return "audio";
  return null;
}

export async function detectKind(file: File): Promise<FileKind | null> {
  return kindOf(new Uint8Array(await file.slice(0, 64).arrayBuffer()));
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toUpperCase().slice(0, 5) : "FILE";
}
