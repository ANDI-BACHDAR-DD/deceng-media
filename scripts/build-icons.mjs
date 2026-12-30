// Draws every size of the app icon from one mark. Run it after a change to the logo: npm run icons
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const mark = `<rect x="3" y="12" width="3.6" height="8" rx="1.8" fill="#06B6D4"/><rect x="8.4" y="7" width="3.6" height="18" rx="1.8" fill="#06B6D4"/><path d="M14 6.6c0-1.9 2-3 3.6-2l11.1 7.9c2.4 1.7 2.4 5.3 0 7l-11.1 7.9c-1.6 1-3.6-.1-3.6-2Z" fill="#8B5CF6"/>`;
/** @param {number} radius @param {number} scale share of the icon that the mark takes */
const icon = (radius, scale) => {
  const size = 32 * scale;
  const x = (32 - size) / 2 - 0.6 * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="${radius}" fill="#0D1018"/><g transform="translate(${x} ${(32 - size) / 2}) scale(${scale})">${mark}</g></svg>`;
};
const out = new URL("../public/icons/", import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL("icon.svg", out), icon(7.5, 0.68));
const png = (svg, size, name) => sharp(Buffer.from(svg), { density: 1200 }).resize(size, size).png().toFile(new URL(name, out).pathname);
await png(icon(7.5, 0.68), 192, "icon-192.png");
await png(icon(7.5, 0.68), 512, "icon-512.png");
// Android and iOS cut these to their own shape, so they fill the square and keep the mark clear of the edge.
await png(icon(0, 0.56), 512, "maskable-512.png");
await png(icon(0, 0.62), 180, "apple-touch-icon.png");
