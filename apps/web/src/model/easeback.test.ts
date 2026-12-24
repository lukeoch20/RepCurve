import type { Equipment, Profile } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { easeBackText } from "./format";
import { migrateCore } from "./migrate";
import { freshProgress } from "@repcurve/engine";
import { findExercise } from "@repcurve/exercises";
import { contextFor, newCore } from "./plan";
import { finishSession, logSet, nextUp, startSession } from "./session";
import { todayPlan } from "./plan";
import type { Core, SessionRecord } from "./types";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 5, 12);
const profile: Profile = {
  sex: "male", age: 40, heightCm: 178, bodyweightKg: 84, trainingHistory: "regular", goal: "strength_muscle",
  daysPerWeek: 3, minutesPerSession: 30, injuries: [], units: "lb",
};
const equipment: Equipment = {
  dumbbells: { kind: "adjustable", min: 5, max: 100, step: 5, unit: "lb", pairs: true }, treadmill: false, mat: true, abRoller: false, pullupBar: false, bench: true, bands: [],
};

/** Start today's session, log every set as planned and finish it. */
function train(core: Core, history: SessionRecord[], now: number): { core: Core; history: SessionRecord[] } {
  let a = startSession(core, history, now, null);
  for (let ref = nextUp(a); ref; ref = nextUp(a)) {
    const p = [...a.plan.supersets.flatMap((s) => s.items), ...(a.plan.finisher ? [a.plan.finisher] : [])].find((x) => x.slot === ref.slot)!;
    a = logSet(a, ref, { loadKg: p.loadKg, reps: p.targetReps, rir: 2 }, core, now);
  }
  const r = finishSession(a, core, now);
  return { core: r.core, history: [...history, r.record] };
}

describe("easing back in after a long break", () => {
  it("lasts until each exercise has had its good sessions, across saving and reloading", () => {
    let s = { core: newCore(profile, equipment, T0), history: [] as SessionRecord[] };
    let now = T0;
    for (let i = 0; i < 9; i++, now += 2 * DAY) s = train(s.core, s.history, now);
    now += 200 * DAY;
    let easier = 0;
    for (; easier < 20; easier++, now += 2 * DAY) {
      const plan = todayPlan(s.core, s.history, now);
      if (!plan.easeBack) break;
      expect(plan.easeBack.first).toBe(easier === 0);
      s = train(s.core, s.history, now);
      s.core = migrateCore(JSON.parse(JSON.stringify(s.core)))!;
    }
    expect(easier).toBeGreaterThanOrEqual(4);
    expect(easier).toBeLessThan(20);
  });

  it("drops what it can't read, and says what's easier and for how long", () => {
    const core = newCore(profile, equipment, T0);
    const p = { ...freshProgress(findExercise("goblet_squat")!, contextFor(core)), topStreak: 1, stalls: 1, retest: true, returning: { left: "x" } };
    const state = migrateCore({ ...core, state: { ...core.state, easeBack: { left: 3, cut: 0.2 }, exercises: { goblet_squat: p } } })!.state;
    expect(state).not.toHaveProperty("easeBack");
    expect(state.exercises["goblet_squat"]).toMatchObject({ rightStreak: 1 });
    for (const k of ["topStreak", "stalls", "retest", "returning"]) expect(state.exercises["goblet_squat"]).not.toHaveProperty(k);
    expect(easeBackText({ first: true, cut: 0.2, left: 3 })).toBe("Weights are about 20% lighter where your equipment allows, with fewer sets where there were several. Each exercise is back to normal after 3 good sessions.");
    expect(easeBackText({ first: false, cut: 0, left: 1 })).toMatch(/^Weights stay where they are.*after 1 good session\.$/);
  });
});
