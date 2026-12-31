/**
 * ISNet for general use, from "Highly Accurate Dichotomous Image Segmentation" by Xuebin Qin and others (Apache-2.0), as converted to ONNX
 * by the rembg project (MIT). `packed` is what scripts/pack-onnx.mjs makes of it.
 */
export const CUTTER = {
  url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx",
  size: 178648008,
  sha: "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a",
  packed: { size: 46769666, sha: "97f514d6d26002f3fb6bfeefa6732b13239e0b39b6a6cfbaa82290d6819d109b" },
};

/** No browser writes AVIF, and Safari doesn't write WebP. These are the encoders of Squoosh. */
export const CODECS = { avif: "@jsquash/avif/codec/enc/avif_enc.wasm", webp: "@jsquash/webp/codec/enc/webp_enc_simd.wasm" };
