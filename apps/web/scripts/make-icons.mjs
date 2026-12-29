// Render the app icons from Buddy (src/assets/brand/Buddy.svg) with headless Chromium.
// Run: pnpm --filter @repcurve/web icons
// Two sets: the real app (Buddy on gold) and the test app (Buddy on light blue).
// (In a container where Playwright can't find its own browser, set CHROMIUM=/path/to/chromium.)
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../public");
export const GOLD = "#ffbd21";
const sets = [
  { prefix: "", bg: GOLD },
  { prefix: "test-", bg: "#a9cfe8" },
];

/** Buddy's artwork, drawn on a 350 × 344 grid. */
const BUDDY = readFileSync(resolve(here, "../src/assets/brand/Buddy.svg"), "utf8").replace(/^<svg[^>]*>|<\/svg>\s*$/g, "");

/** Buddy centred on a 1024 square; at `scale` 2.5 he sits as he does in the designer's app icon. */
export const buddy = (scale) => `<g transform="translate(${512 - 174.8 * scale} ${512 - 172 * scale}) scale(${scale})">${BUDDY}</g>`;

// Full-bleed square art; the OS rounds the corners. The maskable one is smaller, inside the safe zone.
export const art = (bg, scale, size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="${size}" height="${size}"><rect width="1024" height="1024" fill="${bg}"/>${buddy(scale)}</svg>`;

// The browser-tab icon keeps its own rounded corners.
const favicon = (bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="232" fill="${bg}"/>${buddy(2.5)}</svg>\n`;

/** Draw each [file, size, svg] to a PNG with no transparency. */
export async function render(shots) {
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const page = await browser.newPage();
  for (const [path, size, svg] of shots) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
    await page.screenshot({ path });
    console.log("wrote", path);
  }
  await browser.close();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const shots = [];
  for (const { prefix, bg } of sets) {
    writeFileSync(resolve(out, `${prefix}favicon.svg`), favicon(bg));
    for (const [name, size, scale] of [
      ["apple-touch-icon.png", 180, 2.5],
      ["icon-192.png", 192, 2.5],
      ["icon-512.png", 512, 2.5],
      ["icon-512-maskable.png", 512, 1.9],
    ]) shots.push([resolve(out, prefix + name), size, art(bg, scale, size)]);
  }
  await render(shots);
}
