/** What a photo tells about the person who took it. Read only to show what is about to be removed. */
export interface Traces {
  /** Degrees, north and east. */
  place: { latitude: number; longitude: number } | null;
  camera: string | null;
  taken: string | null;
}
export const NO_TRACES: Traces = { place: null, camera: null, taken: null };

const text = (data: Uint8Array, at: number, length: number) => String.fromCharCode(...data.subarray(at, at + length));

/** Where the TIFF block begins that holds these notes, in a JPEG, PNG, WebP or AVIF. */
function locate(data: Uint8Array): number | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data[0] === 0xff && data[1] === 0xd8) {
    for (let at = 2; at + 10 < data.length && data[at] === 0xff; ) {
      const kind = data[at + 1]!;
      // From here on it is only the picture.
      if (kind === 0xda) return null;
      if (kind === 0xe1 && text(data, at + 4, 4) === "Exif") return at + 10;
      at += 2 + view.getUint16(at + 2);
    }
    return null;
  }
  if (text(data, 1, 3) === "PNG") {
    for (let at = 8; at + 12 < data.length; at += 12 + view.getUint32(at)) if (text(data, at + 4, 4) === "eXIf") return at + 8;
    return null;
  }
  if (text(data, 0, 4) === "RIFF" && text(data, 8, 4) === "WEBP") {
    for (let at = 12; at + 8 < data.length; ) {
      const size = view.getUint32(at + 4, true);
      if (text(data, at, 4) === "EXIF") return text(data, at + 8, 4) === "Exif" ? at + 14 : at + 8;
      at += 8 + size + (size % 2);
    }
    return null;
  }
  // AVIF keeps it anywhere in the file. It begins with the order of its bytes, the number 42, and its first directory right after that.
  for (let at = 0; at + 14 < data.length; at += 1) {
    if (data[at] !== data[at + 1] || (data[at] !== 0x49 && data[at] !== 0x4d)) continue;
    const little = data[at] === 0x49;
    if (view.getUint16(at + 2, little) === 42 && view.getUint32(at + 4, little) === 8) return at;
  }
  return null;
}

export function readTraces(data: Uint8Array): Traces {
  try {
    const base = locate(data);
    if (base === null) return NO_TRACES;
    const view = new DataView(data.buffer, data.byteOffset + base, data.byteLength - base);
    const order = view.getUint16(0);
    if (order !== 0x4949 && order !== 0x4d4d) return NO_TRACES;
    const little = order === 0x4949;
    const [short, long] = [(at: number) => view.getUint16(at, little), (at: number) => view.getUint32(at, little)];
    const directory = (at: number) => {
      const found = new Map<number, { type: number; count: number; at: number }>();
      if (at === 0 || at + 2 > view.byteLength) return found;
      for (let index = 0; index < Math.min(short(at), 200); index += 1) {
        const entry = at + 2 + index * 12;
        const [type, count] = [short(entry + 2), long(entry + 4)];
        const size = ({ 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 } as Record<number, number>)[type] ?? 1;
        found.set(short(entry), { type, count, at: size * count > 4 ? long(entry + 8) : entry + 8 });
      }
      return found;
    };
    type Entry = { type: number; count: number; at: number } | undefined;
    const words = (entry: Entry) => (entry && entry.type === 2 ? text(new Uint8Array(view.buffer, view.byteOffset), entry.at, Math.min(entry.count, 100)).split("\0")[0]!.trim() || null : null);
    const degrees = (entry: Entry, side: string | null) => {
      if (!entry || entry.type !== 5 || entry.count < 3) return null;
      const [d, m, s] = [0, 8, 16].map((step) => { const under = long(entry.at + step + 4); return under === 0 ? 0 : long(entry.at + step) / under; });
      const value = d! + m! / 60 + s! / 3600;
      return Number.isFinite(value) ? (side === "S" || side === "W" ? -value : value) : null;
    };
    const main = directory(long(4));
    const pointer = (tag: number) => { const entry = main.get(tag); return entry ? long(entry.at) : 0; };
    const [more, gps] = [directory(pointer(0x8769)), directory(pointer(0x8825))];
    const [latitude, longitude] = [degrees(gps.get(2), words(gps.get(1))), degrees(gps.get(4), words(gps.get(3)))];
    const [maker, model] = [words(main.get(0x010f)), words(main.get(0x0110))];
    // Cameras without a signal write zeros.
    const place = latitude !== null && longitude !== null && (latitude !== 0 || longitude !== 0) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
    return { place, camera: model ? (maker && !model.toLowerCase().startsWith(maker.toLowerCase().split(" ")[0]!) ? `${maker} ${model}` : model) : maker, taken: words(more.get(0x9003)) ?? words(main.get(0x0132)) };
  } catch {
    // Damaged notes are no reason to refuse a photo. They go away like all others.
    return NO_TRACES;
  }
}
