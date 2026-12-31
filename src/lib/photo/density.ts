/** Browsers write pictures without saying how large they are on paper. A pas foto of 3 × 4 cm should come out of the printer as one. */

const PNG = [0x89, 0x50, 0x4e, 0x47];

function crc(bytes: Uint8Array): number {
  let value = ~0;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  }
  return ~value >>> 0;
}

function jpeg(data: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  // The place for it is the JFIF segment at the very beginning. Browsers write one. Where it is missing, it is put in.
  const present = data[2] === 0xff && data[3] === 0xe0 && data[6] === 0x4a && data[7] === 0x46;
  const out = new Uint8Array(data.length + (present ? 0 : 18));
  out.set(data.subarray(0, 2));
  if (!present) out.set([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0], 2);
  out.set(data.subarray(2), present ? 2 : 20);
  out[13] = 1;
  new DataView(out.buffer).setUint16(14, dpi);
  new DataView(out.buffer).setUint16(16, dpi);
  return out;
}

function png(data: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4);
  const meter = Math.round(dpi / 0.0254);
  view.setUint32(8, meter);
  view.setUint32(12, meter);
  chunk[16] = 1;
  view.setUint32(17, crc(chunk.subarray(4, 17)));
  // After the signature and the header, which are always 33 bytes.
  const out = new Uint8Array(data.length + chunk.length);
  out.set(data.subarray(0, 33));
  out.set(chunk, 33);
  out.set(data.subarray(33), 33 + chunk.length);
  return out;
}

export function withDensity(data: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  if (data[0] === 0xff && data[1] === 0xd8) return jpeg(data, dpi);
  if (PNG.every((byte, index) => data[index] === byte)) return png(data, dpi);
  return new Uint8Array(data);
}
