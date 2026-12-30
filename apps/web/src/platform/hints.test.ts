import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadHints, markHintSeen, replayHints, setHintsOff } from "./hints";

const KEY = "repcurve.tips";
let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
});
afterEach(() => vi.unstubAllGlobals());

describe("one-time hints", () => {
  it("honor tips turned off or skipped, and hints already seen, in the old tutorial", () => {
    store.set(KEY, JSON.stringify({ off: true, seen: ["today.welcome", "today.howto"] }));
    expect(loadHints()).toEqual({ off: true, seen: ["today.welcome", "today.howto"] });
  });

  it("keep what's been seen when turned back on, and forget it only on replay", () => {
    markHintSeen("run.set");
    markHintSeen("run.set");
    setHintsOff(true);
    setHintsOff(false);
    expect(loadHints()).toEqual({ off: false, seen: ["run.set"] });
    setHintsOff(true);
    replayHints();
    expect(loadHints()).toEqual({ off: false, seen: [] });
  });

  it("are remembered while the app is open when nothing can be stored", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("no storage"); }, setItem: () => { throw new Error("no storage"); } });
    replayHints();
    markHintSeen("today.howto");
    expect(loadHints().seen).toEqual(["today.howto"]);
  });
});
