import type { Equipment, Profile } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { INITIAL, reducer, type AppState } from "../store/reducer";
import { withAgeNow, yearsBetween } from "./age";
import { asksHealth } from "./health";
import { migrateCore } from "./migrate";
import { newCore, planFor } from "./plan";
import { finishSession, logSet, nextUp, startSession } from "./session";
import type { Core, SessionRecord } from "./types";

const DAY = 86_400_000;

const at = (y: number, m = 6, d = 15) => new Date(y, m - 1, d, 12).getTime();
const T0 = at(2027);
const profile: Profile = {
  sex: "male", age: 35, heightCm: 178, bodyweightKg: 84, trainingHistory: "never", goal: "both",
  daysPerWeek: 4, minutesPerSession: 30, injuries: [], units: "lb",
};
const equipment: Equipment = {
  dumbbells: { kind: "adjustable", min: 5, max: 100, step: 5, unit: "lb", pairs: true }, treadmill: true, mat: true, abRoller: false, pullupBar: false, bench: true, bands: [],
};
const setUp = (p: Profile = profile): AppState => reducer({ ...INITIAL, ready: true }, { type: "setup", profile: p, equipment, now: T0 });
const trained = (core: Core, sessions: number): Core => ({ ...core, state: { ...core.state, strengthSessionsLogged: sessions } });

describe("age over the years", () => {
  it("goes up on the day it was typed, not before", () => {
    const core = setUp().data.core!;
    expect(withAgeNow(core, at(2028, 6, 14))).toBe(core);
    expect(withAgeNow(core, at(2028, 6, 15)).profile.age).toBe(36);
    expect(withAgeNow(core, at(2057, 7, 1)).profile.age).toBe(65);
    expect(yearsBetween(at(2028, 2, 29), at(2029, 2, 28))).toBe(0);
    expect(yearsBetween(at(2028, 2, 29), at(2029, 3, 1))).toBe(1);
  });

  it("is the same whether the app was opened every year or not, and stops at 100", () => {
    let core = setUp().data.core!;
    for (let y = 2028; y <= 2057; y++) core = withAgeNow(core, at(y, 9));
    expect(core).toEqual(withAgeNow(setUp().data.core!, at(2057, 9)));
    expect(withAgeNow(core, at(2150)).profile.age).toBe(100);
  });

  it("puts itself right after the phone's date was wrong", () => {
    const wrong = withAgeNow(setUp().data.core!, at(2067));
    expect(wrong.profile.age).toBe(75);
    expect(withAgeNow(wrong, at(2027, 8))).toMatchObject({ profile: { age: 35 } });
    expect(withAgeNow(wrong, at(2020)).profile.age).toBe(35);
  });

  it("counts from a new age typed in, and not from a setup saved without changing it", () => {
    const s = setUp();
    const same = reducer(s, { type: "setup", profile: { ...profile, daysPerWeek: 3 }, equipment, now: at(2028, 3) });
    expect(reducer(same, { type: "age", now: at(2028) }).data.core!.profile.age).toBe(36);
    const typed = reducer(s, { type: "setup", profile: { ...profile, age: 36 }, equipment, now: at(2028, 3) });
    expect(reducer(typed, { type: "age", now: at(2028) }).data.core!.profile.age).toBe(36);
    expect(reducer(typed, { type: "age", now: at(2029, 3) }).data.core!.profile.age).toBe(37);
  });

  it("counts from the first day on setups from before it was kept, and survives storage", () => {
    const { ageEntered: _, ...old } = setUp().data.core!;
    const core = withAgeNow(migrateCore(old)!, at(2029));
    expect(core.profile.age).toBe(37);
    expect(migrateCore(JSON.parse(JSON.stringify(core)))).toEqual(core);
    expect(migrateCore({ ...core, ageEntered: { age: "x", at: T0 } })!.ageEntered).toBeUndefined();
  });

  it("waits for a workout under way to finish", () => {
    const s = reducer(setUp(), { type: "start", now: T0, minutes: null });
    expect(s.data.active).not.toBeNull();
    expect(reducer(s, { type: "age", now: at(2030) })).toBe(s);
  });
});

describe("turning 65 while using the app", () => {
  const at64 = newCore({ ...profile, age: 64 }, equipment, T0);
  const exercises = (c: Core) => Array.from({ length: 8 }, (_, i) => planFor(c, i).supersets.flatMap((x) => x.items.map((p) => p.exerciseId)));

  it("doesn't make a beginner of someone who has trained here", () => {
    const before = trained(at64, 60);
    const core = withAgeNow(before, at(2028));
    expect(core.profile).toMatchObject({ age: 65, trainedBefore65: true });
    expect(asksHealth(core)).toBe(false);
    expect(exercises(core)).toEqual(exercises(before));
    // It lasts: later years, storage, and setup saved again.
    const later = withAgeNow(migrateCore(JSON.parse(JSON.stringify(core)))!, at(2030));
    expect(later.profile).toMatchObject({ age: 67, trainedBefore65: true });
    const { trainedBefore65: _, ...fromSetup } = later.profile;
    const s = reducer({ ...INITIAL, ready: true, data: { core: later, active: null, history: [] } }, { type: "setup", profile: fromSetup, equipment, now: at(2030) });
    expect(asksHealth(s.data.core!)).toBe(false);
  });

  it("keeps the weights they're lifting", () => {
    let core = trained(newCore({ ...profile, age: 64, goal: "strength_muscle", daysPerWeek: 3 }, equipment, T0), 60);
    let history: SessionRecord[] = [];
    const now = at(2028, 6, 1);
    for (let i = 0; i < 6; i++) {
      let a = startSession(core, history, now + i * 2 * DAY, null);
      for (let ref = nextUp(a); ref; ref = nextUp(a)) {
        const p = [...a.plan.supersets.flatMap((x) => x.items), ...(a.plan.finisher ? [a.plan.finisher] : [])].find((x) => x.slot === ref!.slot)!;
        a = logSet(a, ref, { loadKg: p.loadKg, reps: p.targetReps, rir: 2 }, core, now + i * 2 * DAY);
      }
      const r = finishSession(a, core, now + i * 2 * DAY);
      core = r.core;
      history = [...history, r.record];
    }
    const today = at(2028, 6, 15);
    const older = withAgeNow(core, today);
    expect(older.profile.age).toBe(65);
    const loads = (c: Core) => startSession(c, history, today, null).plan.supersets.flatMap((x) => x.items.map((p) => [p.exerciseId, p.loadKg]));
    expect(loads(core).some(([, kg]) => kg !== null)).toBe(true);
    expect(loads(older)).toEqual(loads(core));
  });

  it("asks the health questions of someone who has hardly trained", () => {
    const core = withAgeNow(trained(at64, 10), at(2028));
    expect(core.profile.trainedBefore65).toBeUndefined();
    expect(asksHealth(core)).toBe(true);
  });
});
