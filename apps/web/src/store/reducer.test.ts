import type { Equipment, Profile } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { exportBackup } from "../model/backup";
import { dayLabel } from "../model/format";
import { nextUp } from "../model/session";
import { INITIAL, reducer, safeReducer, type AppState } from "./reducer";
import { syncReminders, withoutFinished } from "./useAppStore";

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

describe("a body weight from Apple Health", () => {
  const start = () => reducer(reducer(loaded(), { type: "setup", profile, equipment, now: T0 }), { type: "healthWeight", kg: 80.4, now: T0 });
  it("is used for training but left out of backups", () => {
    const s = start();
    expect(s.data.core!.profile.bodyweightKg).toBe(80.4);
    expect(exportBackup(s.data, T0)).not.toMatch(/80\.4|healthWeight/);
    expect(JSON.parse(exportBackup(s.data, T0)).core.profile.bodyweightKg).toBe(84);
  });
  it("stays through other setup changes, until another weight is typed", () => {
    const kept = reducer(start(), { type: "setup", profile: { ...profile, bodyweightKg: 80.4, age: 34 }, equipment, now: T0 });
    expect([kept.data.core!.profile.bodyweightKg, kept.data.core!.healthWeight]).toEqual([80.4, { typedKg: 84, log: [{ at: T0, kg: 80.4 }] }]);
    const typed = reducer(start(), { type: "setup", profile: { ...profile, bodyweightKg: 82 }, equipment, now: T0 });
    expect([typed.data.core!.profile.bodyweightKg, typed.data.core!.healthWeight]).toEqual([82, undefined]);
  });
});

describe("body weight over time", () => {
  const DAY = 86_400_000;
  const start = () => reducer(loaded(), { type: "setup", profile, equipment, now: T0 });
  const type = (s: ReturnType<typeof start>, kg: number, now: number) => reducer(s, { type: "bodyweight", kg, now });
  const weights = (s: ReturnType<typeof start>) => s.data.core!.weights?.map((w) => w.kg);

  it("remembers what it was before each change, wherever it's typed", () => {
    expect(weights(start())).toBeUndefined();
    const a = type(start(), 82, T0 + 5 * DAY);
    expect([weights(a), a.data.core!.profile.bodyweightKg]).toEqual([[84, 82], 82]);
    const b = reducer(a, { type: "setup", profile: { ...profile, bodyweightKg: 80 }, equipment, now: T0 + 9 * DAY });
    expect(weights(b)).toEqual([84, 82, 80]);
    // Setup saved again with the weight as it was: nothing to add.
    expect(weights(reducer(b, { type: "setup", profile: { ...profile, bodyweightKg: 80 }, equipment, now: T0 + 12 * DAY }))).toEqual([84, 82, 80]);
  });
  it("takes a second weight on the same day as a correction, and refuses an impossible one", () => {
    const a = type(type(start(), 28, T0 + 5 * DAY), 82, T0 + 5 * DAY + 60_000);
    expect(weights(a)).toEqual([84, 82]);
    expect(type(a, 5, T0 + 6 * DAY)).toBe(a);
    expect(type(a, NaN, T0 + 6 * DAY)).toBe(a);
  });
  it("keeps the ones from Apple Health out of backups, and drops them once one is typed", () => {
    const h = reducer(reducer(start(), { type: "healthWeight", kg: 80.4, now: T0 + DAY }), { type: "healthWeight", kg: 79.3, now: T0 + 9 * DAY });
    expect(h.data.core!.healthWeight!.log!.map((w) => w.kg)).toEqual([80.4, 79.3]);
    expect(exportBackup(h.data, T0)).not.toMatch(/80\.4|79\.3/);
    const typed = type(h, 78, T0 + 12 * DAY);
    expect([weights(typed), typed.data.core!.healthWeight]).toEqual([[84, 78], undefined]);
  });
});

describe("a workout the app closed in the middle of finishing", () => {
  const finishing = () => {
    let s = reducer(loaded(), { type: "setup", profile, equipment, now: T0 });
    s = reducer(s, { type: "start", now: T0, minutes: null });
    s = reducer(s, { type: "log", ref: nextUp(s.data.active!)!, values: { loadKg: 9.07, reps: 10, rir: 2 }, now: T0 + 60_000 });
    return { before: s.data, after: reducer(s, { type: "finish", now: T0 + 600_000 }).data };
  };
  it("is done when it was counted, and goes back to finish when it wasn't", () => {
    const { before, after } = finishing();
    expect(withoutFinished({ ...after, active: before.active })).toEqual(after);
    expect(withoutFinished({ ...before, history: after.history })).toEqual(before);
    expect(withoutFinished(before)).toBe(before);
  });
  it("doesn't progress twice when only the training state was saved", () => {
    const { before, after } = finishing();
    const again = reducer({ ...loaded(), data: { ...before, core: after.core } }, { type: "finish", now: T0 + 700_000 });
    expect(again.data.core!.state).toEqual(after.core!.state);
    expect([again.data.core!.nextIndex, again.data.history.length]).toEqual([1, 1]);
  });
});

describe("training reminders after a restore or a reset", () => {
  const calls: unknown[] = [];
  const schedule = (ok: boolean) => async (r: unknown, m: number) => (calls.push([r, m]), ok);
  const reminders = { days: [1, 3], time: "07:00" };
  it("are set to what was restored, turned off by a reset, and shown as off when not allowed", async () => {
    const core = reducer(loaded(), { type: "setup", profile, equipment, now: T0 }).data.core!;
    const withThem = { ...core, settings: { ...core.settings, reminders } };
    expect(await syncReminders(withThem, schedule(true))).toBe(true);
    expect(await syncReminders(withThem, schedule(false))).toBe(false);
    expect(await syncReminders(null, schedule(false))).toBe(true);
    expect(calls).toEqual([[reminders, 20], [reminders, 20], [null, 0]]);
  });
});
