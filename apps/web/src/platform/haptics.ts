import { nativeHaptic, type NativeHaptic } from "./native";
import { IS_NATIVE } from "./runtime";

/**
 * A little buzz when you finish a set or a warm-up step, and a bigger one when you finish a session.
 *
 * Android: the Vibration API. iPhone has no web vibration API, but since iOS 18 Safari taps
 * the haptic engine when a switch-style checkbox is toggled, so a hidden one stands in. It only
 * works inside a tap (which is when we call it), and gives one light tick rather than a pattern.
 * Best effort: on anything else this does nothing.
 */

let iosSwitch: HTMLLabelElement | null = null;

function iosTick(): void {
  if (typeof document === "undefined") return;
  if (!iosSwitch) {
    const label = document.createElement("label");
    label.setAttribute("aria-hidden", "true");
    label.style.display = "none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    label.appendChild(input);
    document.body.appendChild(label);
    iosSwitch = label;
  }
  iosSwitch.click();
}

/**
 * Sets, sessions and warm-up checks buzz everywhere they can. The finer ones (a stepper's tick, rest over, a
 * warning) only in the App Store app, where they're real haptics rather than a stand-in.
 */
export type Haptic = NativeHaptic;

/** Android's pattern for each kind that buzzes on the web: on, off, on… in ms. */
const WEB_PATTERN: Partial<Record<Haptic, number | number[]>> = {
  set: 30,
  session: [40, 70, 40, 70, 120],
  check: 15,
  checkAll: [45, 80, 45],
};

export function haptic(kind: Haptic): void {
  if (IS_NATIVE) {
    void nativeHaptic(kind);
    return;
  }
  const pattern = WEB_PATTERN[kind];
  if (pattern === undefined) return;
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
      return;
    }
    iosTick();
    if (kind === "checkAll") window.setTimeout(iosTick, 130);
    // A session gets a short run of ticks; the first is inside the tap, the rest best effort.
    if (kind === "session") {
      window.setTimeout(iosTick, 120);
      window.setTimeout(iosTick, 240);
    }
  } catch {
    // haptics are a nicety
  }
}
