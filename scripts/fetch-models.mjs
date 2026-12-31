// Puts the speech models and their runtime under public/speech/<version>/. The site serves them itself, so a visitor's browser never
// contacts a model hub. Files are downloaded once, checked against speech-models.mjs, and kept for the next build.
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { MODELS, RUNTIME } from "./speech-models.mjs";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const store = process.env.SPEECH_MODELS_DIR ?? at("../node_modules/.cache/deceng-media/models");
const hash = (data) => createHash("sha256").update(data).digest("hex");
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
mkdirSync(store, { recursive: true });

async function fetched(repo, revision, [path, size, sha]) {
  const kept = `${store}/${sha}`;
  if (existsSync(kept) && statSync(kept).size === size && hash(readFileSync(kept)) === sha) return kept;
  const url = `https://huggingface.co/${repo}/resolve/${revision}/${path}`;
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
  throw new Error(`Could not get ${url}: ${problem}. Without a connection to Hugging Face, put the file into ${store} under the name ${sha}.`);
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
    copyFileSync(await fetched(repo, revision, file), to);
  }
}
writeFileSync(at("../src/lib/speech/release.json"), `${JSON.stringify(release, null, 2)}\n`);
console.log(`Speech models ${version} are in place`);
