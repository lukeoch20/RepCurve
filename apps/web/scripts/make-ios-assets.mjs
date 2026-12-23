// Render the App Store app's icon (1024 × 1024, no transparency) and launch screen image from the
// same mark as the web icons. Run: node scripts/make-ios-assets.mjs
// (In a container where Playwright can't find its own browser, set CHROMIUM=/path/to/chromium.)
import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const assets = resolve(dirname(fileURLToPath(import.meta.url)), "../ios/App/App/Assets.xcassets");
// Keep in step with scripts/make-icons.mjs and CurveMark in src/ui/common.tsx.
const MARK =
  `<rect x="9" y="40" width="22" height="34.5" rx="5.8"/>` +
  `<rect x="30" y="52.8" width="7.8" height="7.1"/>` +
  `<rect x="36.8" y="29" width="23.8" height="46.8" rx="6"/>` +
  `<rect x="59.6" y="52.8" width="8.1" height="7.1"/>` +
  `<rect x="66.7" y="17.6" width="24.3" height="64.8" rx="6.5"/>`;

const svg = (size, bg, fg, scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}">` +
  `<rect width="100" height="100" fill="${bg}"/>` +
  `<g fill="${fg}" transform="translate(50 50) scale(${scale}) translate(-50 -50)">${MARK}</g></svg>`;

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await browser.newPage();
const shots = [
  // The App Store icon: full bleed, iOS rounds the corners.
  ["AppIcon.appiconset/AppIcon-512@2x.png", 1024, "#ffffff", "#2a2e33", 0.78],
  // The launch screen, in Bluebird's background so opening the app doesn't flash white.
  ["Splash.imageset/splash-2732x2732.png", 2732, "#eaf1fb", "#1f5fd1", 0.16],
  ["Splash.imageset/splash-2732x2732-1.png", 2732, "#eaf1fb", "#1f5fd1", 0.16],
  ["Splash.imageset/splash-2732x2732-2.png", 2732, "#eaf1fb", "#1f5fd1", 0.16],
];
for (const [name, size, bg, fg, scale] of shots) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0">${svg(size, bg, fg, scale)}</body></html>`);
  await page.screenshot({ path: resolve(assets, name), omitBackground: false });
  console.log("wrote", name);
}
await browser.close();
