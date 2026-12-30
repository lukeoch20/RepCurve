// Render the App Store app's icon (1024 × 1024, no transparency) and launch screen image from the
// same artwork as the web icons. Run: node scripts/make-ios-assets.mjs
// (In a container where Playwright can't find its own browser, set CHROMIUM=/path/to/chromium.)
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { GOLD, art, render } from "./make-icons.mjs";

const assets = resolve(dirname(fileURLToPath(import.meta.url)), "../ios/App/App/Assets.xcassets");
// The launch screen, in Fieldhouse's background so opening the app doesn't flash another colour.
const splash = art("#fcf5e5", 0.42, 2732);
await render([
  // The App Store icon: full bleed, iOS rounds the corners.
  [resolve(assets, "AppIcon.appiconset/AppIcon-512@2x.png"), 1024, art(GOLD, 2.5, 1024)],
  ...["", "-1", "-2"].map((n) => [resolve(assets, `Splash.imageset/splash-2732x2732${n}.png`), 2732, splash]),
]);
