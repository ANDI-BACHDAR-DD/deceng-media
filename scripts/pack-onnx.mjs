// Makes an ONNX model a quarter of its size: large weights become 8-bit numbers with one scale for each channel, and a
// DequantizeLinear node turns them back into 32-bit ones when the model is loaded. The calculation itself stays in 32 bits, so the
// result hardly changes. Written against the wire format of protobuf, because a library for it would be larger than this file.

const readVarint = (data, at) => {
  let [value, shift, next] = [0, 1, at];
  for (;;) {
    const byte = data[next++];
    value += (byte & 127) * shift;
    if (byte < 128) return [value, next];
    shift *= 128;
  }
};
/** The fields of a message, in their order, as views on the original bytes. */
function* fields(data) {
  for (let at = 0; at < data.length; ) {
    const start = at;
    let tag;
    [tag, at] = readVarint(data, at);
    const [field, wire] = [Math.floor(tag / 8), tag & 7];
    let value = null;
    if (wire === 0) [value, at] = readVarint(data, at);
    else if (wire === 1) at += 8;
    else if (wire === 5) at += 4;
    else if (wire === 2) {
      let length;
      [length, at] = readVarint(data, at);
      value = data.subarray(at, at + length);
      at += length;
    } else throw new Error(`Unknown wire type ${wire}`);
    yield { field, wire, value, raw: data.subarray(start, at) };
  }
}
const varint = (value) => {
  const out = [];
  for (let rest = value; ; rest = Math.floor(rest / 128)) {
    if (rest < 128) return Buffer.from([...out, rest]);
    out.push((rest % 128) | 128);
  }
};
const bytes = (field, value) => Buffer.concat([varint(field * 8 + 2), varint(value.length), value]);
const text = (field, value) => bytes(field, Buffer.from(value));
const number = (field, value) => Buffer.concat([varint(field * 8), varint(value)]);

const FLOAT = 1;
const INT8 = 3;
const tensor = (name, type, dims, data) => Buffer.concat([...dims.map((dim) => number(1, dim)), number(2, type), text(8, name), bytes(9, data)]);
const dequantize = (name) => Buffer.concat([text(1, `${name}_q`), text(1, `${name}_s`), text(2, name), text(3, `${name}_dq`), text(4, "DequantizeLinear"), bytes(5, Buffer.concat([text(1, "axis"), number(3, 0), number(20, 2)]))]);

/** Large weights with more than one dimension, or null for a tensor that stays as it is. */
function weights(message) {
  const dims = [];
  let [type, name, raw] = [0, "", null];
  for (const { field, wire, value } of fields(message)) {
    if (field === 1 && wire === 0) dims.push(value);
    else if (field === 1) for (let at = 0; at < value.length; ) { const [dim, next] = readVarint(value, at); dims.push(dim); at = next; }
    else if (field === 2) type = value;
    else if (field === 8) name = Buffer.from(value).toString();
    else if (field === 9) raw = value;
  }
  const size = dims.reduce((product, dim) => product * dim, 1);
  if (type !== FLOAT || !raw || dims.length < 2 || size < 4096) return null;
  // The bytes may begin at any address, and an array of floats may not.
  return { name, dims, values: new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)) };
}

/** Keeps only the first output: the others help in training and cost time. */
export function pack(model) {
  const parts = [];
  for (const part of fields(model)) {
    if (part.field !== 7) {
      parts.push(part.raw);
      continue;
    }
    const [front, rest] = [[], []];
    let outputs = 0;
    for (const { field, value, raw } of fields(part.value)) {
      if (field === 12 && outputs++ > 0) continue;
      const found = field === 5 ? weights(value) : null;
      if (!found) {
        rest.push(raw);
        continue;
      }
      const { name, dims, values } = found;
      const channels = dims[0];
      const each = values.length / channels;
      const small = new Int8Array(values.length);
      const scales = new Float32Array(channels);
      for (let channel = 0; channel < channels; channel += 1) {
        const [from, to] = [channel * each, (channel + 1) * each];
        let most = 1e-12;
        for (let index = from; index < to; index += 1) most = Math.max(most, Math.abs(values[index]));
        scales[channel] = most / 127;
        for (let index = from; index < to; index += 1) small[index] = Math.round(values[index] / scales[channel]);
      }
      front.push(bytes(1, dequantize(name)));
      rest.push(bytes(5, tensor(`${name}_q`, INT8, dims, Buffer.from(small.buffer))), bytes(5, tensor(`${name}_s`, FLOAT, [channels], Buffer.from(scales.buffer))));
    }
    parts.push(bytes(7, Buffer.concat([...front, ...rest])));
  }
  return Buffer.concat(parts);
}
