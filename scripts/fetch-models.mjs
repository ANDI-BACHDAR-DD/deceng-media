// Puts the models and codecs under public/speech/<version>/ and public/photo/<version>/. The site serves them itself, so a visitor's
// browser never contacts a model hub. Files are downloaded once, checked against their SHA-256, and kept for the next build.
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { pack } from "./pack-onnx.mjs";
import { CODECS, CUTTER } from "./photo-models.mjs";
import { MODELS, RUNTIME } from "./speech-models.mjs";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const store = process.env.SPEECH_MODELS_DIR ?? at("../node_modules/.cache/deceng-media/models");
const hash = (data) => createHash("sha256").update(data).digest("hex");
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
mkdirSync(store, { recursive: true });

const hub = (repo, revision, path) => `https://huggingface.co/${repo}/resolve/${revision}/${path}`;

async function fetched(url, size, sha) {
  const kept = `${store}/${sha}`;
  if (existsSync(kept) && statSync(kept).size === size && hash(readFileSync(kept)) === sha) return kept;
  let problem = "";
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`answer ${response.status}`);
      const data = Buffer.from(await response.arrayBuffer());
      if (data.length !== size || hash(data) !== sha) throw new Error("the file is not the one that was checked");
      writeFileSync(`${kept}.part`, data);
      renameSync(`${kept}.part`, kept);
      return kept;
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
      await pause(attempt * 1500);
    }
  }
  throw new Error(`Could not get ${url}: ${problem}. Without a connection, put the file into ${store} under the name ${sha}.`);
}

const ort = JSON.parse(readFileSync(at("../node_modules/onnxruntime-web/package.json"), "utf8")).version;
// The version covers every file, so an address never changes its content.
const version = hash(JSON.stringify([ort, MODELS, RUNTIME])).slice(0, 10);
const root = at("../public/speech/");
const target = `${root}${version}/`;
rmSync(root, { recursive: true, force: true });

const release = { version, runtime: {}, models: {} };
for (const [chip, name] of Object.entries(RUNTIME)) {
  mkdirSync(target, { recursive: true });
  for (const ending of ["mjs", "wasm"]) cpSync(at(`../node_modules/onnxruntime-web/dist/${name}.${ending}`), `${target}${name}.${ending}`);
  release.runtime[chip] = { file: name, bytes: statSync(`${target}${name}.wasm`).size };
}
for (const [name, { repo, revision, common, cpu, gpu }] of Object.entries(MODELS)) {
  release.models[name] = Object.fromEntries(Object.entries({ common, cpu, gpu }).map(([part, files]) => [part, files.map(([path, bytes]) => ({ path, bytes }))]));
  for (const file of [...common, ...cpu, ...gpu]) {
    if (process.env.SPEECH_CPU_ONLY && gpu.includes(file)) continue;
    const to = `${target}${name}/${file[0]}`;
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(await fetched(hub(repo, revision, file[0]), file[1], file[2]), to);
  }
}
writeFileSync(at("../src/lib/speech/release.json"), `${JSON.stringify(release, null, 2)}\n`);
console.log(`Speech models ${version} are in place`);

// The model that cuts out what a photo is about, packed to a quarter of its size, and two encoders that browsers lack.
const photo = hash(JSON.stringify([CUTTER, CODECS])).slice(0, 10);
const photos = at("../public/photo/");
rmSync(photos, { recursive: true, force: true });
mkdirSync(`${photos}${photo}`, { recursive: true });
const packed = `${store}/${CUTTER.packed.sha}`;
if (!existsSync(packed) || hash(readFileSync(packed)) !== CUTTER.packed.sha) {
  const data = pack(readFileSync(await fetched(CUTTER.url, CUTTER.size, CUTTER.sha)));
  if (hash(data) !== CUTTER.packed.sha) throw new Error("The packed model is not the one that was checked.");
  writeFileSync(packed, data);
}
copyFileSync(packed, `${photos}${photo}/cutter.onnx`);
const codecs = {};
for (const [name, path] of Object.entries(CODECS)) {
  copyFileSync(at(`../node_modules/${path}`), `${photos}${photo}/${name}.wasm`);
  codecs[name] = statSync(`${photos}${photo}/${name}.wasm`).size;
}
mkdirSync(at("../src/lib/photo/"), { recursive: true });
writeFileSync(at("../src/lib/photo/release.json"), `${JSON.stringify({ version: photo, cutter: CUTTER.packed.size, codecs }, null, 2)}\n`);
console.log(`Photo model ${photo} is in place`);
