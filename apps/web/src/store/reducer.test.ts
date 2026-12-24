import type { Equipment, Profile } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { dayLabel } from "../model/format";
import { nextUp } from "../model/session";
import { INITIAL, reducer, safeReducer, type AppState } from "./reducer";

const profile: Profile = {
  sex: "male", age: 33, heightCm: 178, bodyweightKg: 84, trainingHistory: "never", goal: "both",
  daysPerWeek: 4, minutesPerSession: 20, injuries: [], units: "lb",
};
const equipment: Equipment = {
  dumbbells: { kind: "fixed", weights: [10, 15, 20, 25, 30], unit: "lb", pairs: true },
  treadmill: true, mat: true, abRoller: true, pullupBar: false, bench: false, bands: [],
};
const T0 = Date.UTC(2026, 9, 5, 12);

const loaded = (): AppState => reducer(INITIAL, { type: "loaded", data: { core: null, active: null, history: [] } });

describe("reducer: a session from setup to finish", () => {
  it("sets up, starts, logs, finishes and moves to the next session", () => {
    let s = reducer(loaded(), { type: "setup", profile, equipment, now: T0 });
    expect(s.data.core!.nextIndex).toBe(0);
    s = reducer(s, { type: "start", now: T0, minutes: null });
    expect(s.data.active).not.toBeNull();
    // Starting twice doesn't replace the session in progress.
    expect(reducer(s, { type: "start", now: T0 + 1, minutes: null }).data.active).toBe(s.data.active);
    const ref = nextUp(s.data.active!)!;
    s = reducer(s, { type: "log", ref, values: { loadKg: 9.07, reps: 10, rir: 2 }, now: T0 + 60_000 });
    expect(s.data.active!.sets).toHaveLength(1);
    s = reducer(s, { type: "finish", now: T0 + 20 * 60_000 });
    expect(s.data.active).toBeNull();
    expect(s.data.history).toHaveLength(1);
    expect(s.data.core!.nextIndex).toBe(1);
    expect(s.finished?.id).toBe(s.data.history[0]!.id);
  });

  it("adds a set and takes it back", () => {
    let s = reducer(loaded(), { type: "setup", profile, equipment, now: T0 });
    s = reducer(s, { type: "start", now: T0, minutes: null });
    const slot = nextUp(s.data.active!)!.slot;
    s = reducer(s, { type: "addSet", slot });
    expect(s.data.active!.extraSets).toEqual({ [slot]: 1 });
    s = reducer(s, { type: "removeAddedSet", slot });
    expect(s.data.active!.extraSets).toEqual({});
  });

  it("skips a session without starting it", () => {
    let s = reducer(loaded(), { type: "setup", profile, equipment, now: T0 });
    s = reducer(s, { type: "skip", now: T0 });
    expect(s.data.history[0]!.skipped).toBe(true);
    expect(s.data.core!.nextIndex).toBe(1);
  });

  it("discards a session in progress without touching progress", () => {
    let s = reducer(loaded(), { type: "setup", profile, equipment, now: T0 });
    const core = s.data.core;
    s = reducer(s, { type: "start", now: T0, minutes: null });
    s = reducer(s, { type: "discard" });
    expect(s.data.active).toBeNull();
    expect(s.data.core).toBe(core);
    expect(s.data.history).toHaveLength(0);
  });

  it("merges settings changes", () => {
    let s = reducer(loaded(), { type: "setup", profile, equipment, now: T0 });
    s = reducer(s, { type: "settings", settings: { restSec: 120 } });
    expect(s.data.core!.settings.restSec).toBe(120);
    expect(s.data.core!.settings.transitionSec).toBe(20);
  });
});

describe("reducer: setting up again after the setup was lost", () => {
  it("starts the programme over without reusing the numbers of sessions already logged", () => {
    const old = [0, 1, 2].map((index) => ({ id: `r${index}`, index, kind: "strength", finishedAt: T0 + index }) as AppState["data"]["history"][number]);
    const start = reducer(INITIAL, { type: "loaded", data: { core: null, active: null, history: old } });
    const s = reducer(start, { type: "setup", profile, equipment, now: T0 });
    expect(s.data.history).toHaveLength(3);
    expect(s.data.core!.nextIndex).toBe(3);
    expect(s.data.core!.nextIndex + s.data.core!.positionOffset!).toBe(0);
  });
});

describe("dayLabel", () => {
  it("names today, yesterday, weekdays, then dates", () => {
    const now = new Date(2026, 9, 7, 9).getTime();
    expect(dayLabel(new Date(2026, 9, 7, 0, 5).getTime(), now)).toBe("Today");
    expect(dayLabel(new Date(2026, 9, 6, 23, 30).getTime(), now)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 9, 3, 12).getTime(), now)).toBe(new Date(2026, 9, 3).toLocaleDateString(undefined, { weekday: "long" }));
    expect(dayLabel(new Date(2026, 8, 20, 12).getTime(), now)).toBe(new Date(2026, 8, 20).toLocaleDateString(undefined, { month: "short", day: "numeric" }));
  });
});

describe("reducer: training at home and at a gym", () => {
  const gym: Equipment = { ...equipment, barbell: true, rack: true, cables: true, machines: ["leg_press", "lat_pulldown", "chest_press"] };

  it("plans from where the user trains today, and switches with the place", () => {
    let s = reducer(loaded(), { type: "setup", profile, equipment, locations: { home: equipment, gym, at: "home" }, now: T0 });
    expect(s.data.core!.equipment).toEqual(equipment);
    s = reducer(s, { type: "location", at: "gym" });
    expect(s.data.core!.equipment).toEqual(gym);
    expect(s.data.core!.locations!.at).toBe("gym");
    // Changing units from Settings keeps both places.
    s = reducer(s, { type: "setup", profile: { ...profile, units: "kg" }, equipment: s.data.core!.equipment, now: T0 });
    expect(s.data.core!.locations!.home).toEqual(equipment);
    expect(s.data.core!.equipment).toEqual(gym);
  });

  it("doesn't switch place in the middle of a session", () => {
    let s = reducer(loaded(), { type: "setup", profile, equipment, locations: { home: equipment, gym, at: "home" }, now: T0 });
    s = reducer(s, { type: "start", now: T0, minutes: null });
    expect(reducer(s, { type: "location", at: "gym" })).toBe(s);
  });
});

describe("L2: an action that fails changes nothing", () => {
  // Data the engine can't plan from (an unknown goal got past every check), so starting throws.
  const broken = (): AppState => {
    const s = safeReducer(loaded(), { type: "setup", profile, equipment, now: T0 });
    return { ...s, data: { ...s.data, core: { ...s.data.core!, profile: { ...profile, goal: "unknown" as never } } } };
  };

  it("the plain reducer throws, so this is a real failure", () => {
    expect(() => reducer(broken(), { type: "start", now: T0, minutes: null })).toThrow();
  });

  it("keeps the data exactly as it was and records what failed", () => {
    const before = broken();
    const after = safeReducer(before, { type: "start", now: T0 + 5, minutes: null });
    // The same objects: nothing is saved, nothing re-renders from new data.
    expect(after.data).toBe(before.data);
    expect(after.finished).toBe(before.finished);
    expect(after.failure).toMatchObject({ action: "start" });
    expect(after.failure!.error).toBeInstanceOf(Error);
    // Each failure is a new record, so the app notices a repeat.
    const again = safeReducer(after, { type: "start", now: T0 + 6, minutes: null });
    expect(again.failure).not.toBe(after.failure);
    expect(again.data).toBe(before.data);
  });

  it("carries on as usual for actions that work", () => {
    const s = safeReducer(safeReducer(broken(), { type: "start", now: T0, minutes: null }), { type: "settings", settings: { restSec: 90 } });
    expect(s.data.core!.settings.restSec).toBe(90);
  });
});
