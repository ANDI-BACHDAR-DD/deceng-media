// Puts ffmpeg.wasm under public/ffmpeg/<version>/, straight from the installed packages. The app serves it itself, so the page never
// talks to a CDN, and a new version gets a new address.
import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";

const modules = new URL("../node_modules/@ffmpeg/", import.meta.url);
const version = JSON.parse(readFileSync(new URL("core/package.json", modules), "utf8")).version;
const root = new URL("../public/ffmpeg/", import.meta.url);
const target = new URL(`${version}/`, root);
rmSync(root, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

// The worker that the library starts, with the files it imports. Bundlers can't follow the address it loads the engine from.
for (const file of ["worker.js", "const.js", "errors.js", "utils.js"]) cpSync(new URL(`ffmpeg/dist/esm/${file}`, modules), new URL(file, target));
const sizes = {};
for (const [name, folder] of [["single", "core"], ["threads", "core-mt"]]) {
  mkdirSync(new URL(`${name}/`, target));
  for (const file of ["ffmpeg-core.js", "ffmpeg-core.wasm"]) cpSync(new URL(`${folder}/dist/esm/${file}`, modules), new URL(`${name}/${file}`, target));
  sizes[name] = statSync(new URL(`${name}/ffmpeg-core.wasm`, target)).size;
}
// Servers send the engine compressed and don't say how large it will be. The progress bar needs to know.
writeFileSync(new URL("../src/lib/ffmpeg/release.json", import.meta.url), `${JSON.stringify({ version, sizes }, null, 2)}\n`);
