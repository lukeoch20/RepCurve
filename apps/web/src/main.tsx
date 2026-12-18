import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { applyStyle, loadStyle, styleChosen } from "./platform/style";
import { followTextSize, hideSplash } from "./platform/native";
import { IS_NATIVE } from "./platform/runtime";
import { setUpdateReady } from "./platform/update";
import "./fonts.css";
import "./styles.css";
import "./bluebird.css";
import "./forge.css";
import "./pixel.css";
import "./gold.css";
import "./diamond.css";

declare const __RUNTIME__: "pwa" | "artifact" | "ios";

// The chosen look goes on before the first render, so the app never flashes another.
applyStyle(loadStyle());
// Until a look is picked, follow the phone when it switches between light and dark.
// (A look that matches the phone also needs the status bar redrawn, so it's put on again too.)
window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => {
  if (!styleChosen() || loadStyle() === "classic") applyStyle(loadStyle());
});
if (IS_NATIVE) {
  void followTextSize();
  void hideSplash();
}

createRoot(document.getElementById("root")!).render(<App />);

if (__RUNTIME__ === "pwa" && "serviceWorker" in navigator && import.meta.env.PROD) {
  // Fonts used to come from a font service and were cached here; they ship with the app now.
  if ("caches" in window) void caches.delete("fonts").catch(() => {});
  void import("virtual:pwa-register")
    .then(({ registerSW }) => {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh: () => setUpdateReady(() => updateSW(true)),
        // A home-screen app resumes without reloading, so look for a new version whenever it
        // comes back to the foreground, and hourly while it stays open.
        onRegisteredSW: (_url, registration) => {
          if (!registration) return;
          const check = () => void registration.update().catch(() => {});
          document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") check();
          });
          setInterval(check, 60 * 60 * 1000);
        },
      });
    })
    .catch(() => {
      // offline support is a bonus; the app works without it
    });
}
