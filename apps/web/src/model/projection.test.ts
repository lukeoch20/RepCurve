import type { Equipment, Profile } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { newCore, rescheduled } from "./plan";
import { weeklyAdherence } from "./progress";
import { daysPerWeekAt, scheduleOf } from "./schedule";
import { adherence, liftObservations, previewProjection, userProjection } from "./projection";
import type { SessionRecord } from "./types";

const profile: Profile = {
  sex: "male", age: 33, heightCm: 178, bodyweightKg: 84, trainingHistory: "never", goal: "both",
  daysPerWeek: 4, minutesPerSession: 20, injuries: [], units: "lb",
};
const equipment: Equipment = {
  dumbbells: { kind: "fixed", weights: [10, 15, 20, 25, 30], unit: "lb", pairs: true },
  treadmill: true, mat: true, abRoller: true, pullupBar: false, bench: false, bands: [],
};
const T0 = Date.UTC(2026, 9, 5);
const DAY = 86_400_000;

function rec(i: number, day: number, load: number, reps: number): SessionRecord {
  return {
    id: `s${i}`, index: i, kind: "strength", name: "Full body A", week: 1, startedAt: T0 + day * DAY, finishedAt: T0 + day * DAY,
    activeMinutes: 20, plan: {} as SessionRecord["plan"], changes: [], cardio: null, deload: false, comeback: false, skipped: false,
    sets: [{ exerciseId: "goblet_squat", slot: "A.squat", setIndex: 0, loadKg: load, reps, rir: 2, at: 0 }],
  };
}

describe("projection glue", () => {
  it("previews a plan before any training", () => {
    const p = previewProjection(profile, equipment);
    expect(p.points.find((x) => x.week === 12)!.strengthPct.mid).toBeGreaterThan(10);
  });

  it("turns history into lift observations measured in weeks", () => {
    const obs = liftObservations([rec(0, 0, 10, 10), rec(1, 14, 10, 14)], new Date(T0).toISOString());
    expect(obs).toHaveLength(2);
    expect(obs[1]!.week).toBeCloseTo(2);
  });

  it("measures adherence from the first session, after two full weeks (RC-30)", () => {
    const core = newCore(profile, equipment, T0);
    expect(adherence(core, [], T0 + 30 * DAY)).toBeUndefined();
    // Set up on day 0, first session on day 7: a week later it's too early to judge.
    expect(adherence(core, [rec(0, 7, 10, 10)], T0 + 15 * DAY)).toBeUndefined();
    const eight = Array.from({ length: 8 }, (_, i) => rec(i, 7 + i * 1.75, 10, 10));
    expect(adherence(core, eight, T0 + 21 * DAY)).toBeCloseTo(1);
    expect(adherence(core, eight.slice(0, 4), T0 + 21 * DAY)).toBeCloseTo(0.5);
  });

  it("projects for a user with history", () => {
    const core = newCore(profile, equipment, T0);
    const p = userProjection(core, [rec(0, 0, 10, 10)], T0 + 2 * DAY);
    expect(p.points).toHaveLength(5);
  });

  it("keeps past adherence when days per week change (RC-04)", () => {
    // Eight sessions over the four weeks since the first one, on a two-day plan: 100%.
    const core = newCore({ ...profile, daysPerWeek: 2 }, equipment, T0);
    const eight = Array.from({ length: 8 }, (_, i) => rec(i, i * 3.5, 10, 10));
    const now = T0 + 28 * DAY;
    expect(adherence(core, eight, now)).toBeCloseTo(1);
    for (const days of [4, 6]) {
      // Changing the plan now changes only what's planned from now on.
      const changed = rescheduled(core, { ...core.profile, daysPerWeek: days }, equipment, now);
      expect(adherence(changed, eight, now)).toBeCloseTo(1);
      // A week later on the new plan, with nothing done, only that week counts against it.
      expect(adherence(changed, eight, now + 7 * DAY)).toBeCloseTo(8 / (8 + days));
      const weeks = weeklyAdherence(eight, (t) => daysPerWeekAt(scheduleOf(changed), t), now - DAY);
      expect(weeks.every((w) => w.planned === 2)).toBe(true);
    }
  });

  it("treats a setup without a recorded schedule as unchanged since the start", () => {
    const { schedule: _, ...legacy } = newCore(profile, equipment, T0);
    expect(scheduleOf(legacy)).toEqual([{ from: T0, daysPerWeek: 4 }]);
  });

  it("reports no measured adherence without history", () => {
    const core = newCore(profile, equipment, T0);
    expect(userProjection(core, [], T0 + 30 * DAY).dose.measuredAdherence).toBeNull();
  });
});
