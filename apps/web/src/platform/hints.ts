import { storageKey } from "./channel";

/** Which one-time hints this device has seen, and whether hints are off. The key and shape are the old tutorial's. */
const KEY = storageKey("tips");

export interface HintsState {
  off: boolean;
  seen: string[];
}

// Used where storage isn't available, so a hint still shows once while the app is open.
let memory: HintsState = { off: false, seen: [] };

export function loadHints(): HintsState {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      return { off: o["off"] === true, seen: Array.isArray(o["seen"]) ? o["seen"].filter((s): s is string => typeof s === "string") : [] };
    }
  } catch {
    // unreadable, or no storage here
  }
  return memory;
}

function save(state: HintsState): void {
  memory = state;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // per-device convenience only
  }
}

export function markHintSeen(id: string): void {
  const s = loadHints();
  if (!s.seen.includes(id)) save({ ...s, seen: [...s.seen, id] });
}

/** Turning hints back on keeps what's been seen; only `replayHints` clears it. */
export function setHintsOff(off: boolean): void {
  save({ ...loadHints(), off });
}

export function replayHints(): void {
  save({ off: false, seen: [] });
}
