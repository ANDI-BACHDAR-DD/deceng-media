"use client";

import type { Keepable } from "@/lib/kept";
import speech from "@/lib/speech/release.json";
import release from "./release.json";

const BASE = `/photo/${release.version}/`;
export const PHOTO_CACHE = `photo-${release.version}`;
export const CUTTER: Keepable = { url: `${BASE}cutter.onnx`, bytes: release.cutter };
export const codec = (name: keyof typeof release.codecs): Keepable => ({ url: `${BASE}${name}.wasm`, bytes: release.codecs[name] });

/** The runtime is the one of the speech model, so whoever has used one of the two has it for the other. */
export const RUNTIME_CACHE = `speech-${speech.version}`;
export const RUNTIME: Keepable = { url: `/speech/${speech.version}/${speech.runtime.cpu.file}.wasm`, bytes: speech.runtime.cpu.bytes };
export const RUNTIME_SCRIPT = `/speech/${speech.version}/${speech.runtime.cpu.file}.mjs`;
