import { getExercise } from "@repcurve/exercises";
import { kgToLb, lbToKg } from "@repcurve/shared";
import type { Equipment, Profile } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { benchmarkDelayWeeks, returnPlan } from "./care.js";
import { makeContext } from "./context.js";
import { planSessionWith } from "./generate.js";
import { startingLoadKg } from "./loads.js";
import { freshProgress } from "./progression.js";
import { applyState, initialTrainingState, prescriptionsOf, recordSession, type TrainingState } from "./state.js";
import { logSession, onTarget } from "./testkit.js";
import type { SessionPlan } from "./types.js";

const equipment: Equipment = {
  dumbbells: { kind: "adjustable", min: 5, max: 200, step: 5, unit: "lb", pairs: true } as Equipment["dumbbells"],
  treadmill: true, mat: true, abRoller: false, pullupBar: false, bench: true, bands: [],
};
const person = (p: Partial<Profile> = {}): Profile => ({
  sex: "male", age: 33, heightCm: 178, bodyweightKg: 90, trainingHistory: "regular", goal: "both",
  daysPerWeek: 3, minutesPerSession: 45, injuries: [], units: "lb", ...p,
});
const goblet = getExercise("goblet_squat");
const first = (p: Partial<Profile>) => startingLoadKg(goblet, person(p), equipment, "intermediate", [8, 12], 2)!;
const weeks = (ctx: ReturnType<typeof makeContext>, from: number, to: number): SessionPlan[] =>
  Array.from({ length: (to - from + 1) * ctx.template.length }, (_, i) => planSessionWith(ctx, (from - 1) * ctx.template.length + i));
const benchmarks = (plans: SessionPlan[]) => plans.flatMap(prescriptionsOf).filter((p) => p.benchmarkSet).length;

describe("first loads", () => {
  it("stop growing with body weight past BMI 30, and are untouched below it", () => {
    expect(first({ bodyweightKg: 200 })).toBe(first({ bodyweightKg: 30 * 1.78 * 1.78 }));
    expect(first({ bodyweightKg: 90 })).toBeGreaterThan(first({ bodyweightKg: 70 }));
  });
  it("are lower from 65, and lower again from 75", () => {
    const usual = kgToLb(first({ age: 64 }));
    const at = (age: number) => kgToLb(first({ age }));
    expect(at(64)).toBeCloseTo(kgToLb(first({ age: 20 })));
    for (const [age, share] of [[65, 0.75], [74, 0.75], [75, 0.6], [90, 0.6]] as const) {
      expect(at(age)).toBeLessThanOrEqual(usual * share + 5 * share);
      expect(at(age)).toBeGreaterThan(usual * share - 5);
    }
  });
});

describe("benchmark sets by age", () => {
  it("start in week 1 for most adults, later from 65, and never under 18", () => {
    expect([17, 18, 64, 65, 74, 75].map(benchmarkDelayWeeks)).toEqual([null, 0, 0, 2, 2, 4]);
    for (const split of ["full_body", "push_pull", "upper_lower"] as const) {
      for (const [age, delay] of [[40, 0], [70, 2], [80, 4]] as const) {
        const ctx = makeContext(person({ age, split }), equipment);
        if (delay > 0) expect(benchmarks(weeks(ctx, 1, delay)), `${split} ${age}`).toBe(0);
        expect(benchmarks(weeks(ctx, delay + 1, delay + 1)), `${split} ${age}`).toBeGreaterThan(0);
      }
      expect(benchmarks(weeks(makeContext(person({ age: 16, split }), equipment), 1, 14)), split).toBe(0);
    }
  });
});

describe("cardio for people 65 and over who never trained", () => {
  const efforts = (p: Partial<Profile>, from: number, to: number) =>
    weeks(makeContext(person({ goal: "both", daysPerWeek: 4, trainingHistory: "never", ...p }), equipment), from, to)
      .flatMap((s) => s.cardio?.segments ?? []).filter((s) => s.intent === "hard").map((s) => s.effort);
  it("has no intervals for four weeks, then effort 7", () => {
    expect(efforts({ age: 65 }, 1, 4)).toEqual([]);
    expect(new Set(efforts({ age: 65 }, 5, 8))).toEqual(new Set([7]));
    expect(new Set(efforts({ age: 64 }, 2, 4))).toEqual(new Set([8]));
    expect(new Set(efforts({ age: 70, trainingHistory: "regular" }, 1, 4))).toEqual(new Set([8]));
  });
});

describe("coming back after a break", () => {
  const ctx = makeContext(person(), equipment);
  const perWeek = ctx.strengthPerWeek;
  const strength = weeks(ctx, 2, 5).filter((s) => s.kind === "strength");
  /** Every exercise in the plan is known, at 100 lb. */
  const trained = (): TrainingState => {
    const s = { ...initialTrainingState(), strengthSessionsLogged: 30, deloadRemaining: 2 };
    for (const p of strength.flatMap(prescriptionsOf)) {
      s.exercises[p.exerciseId] = { ...freshProgress(getExercise(p.exerciseId), ctx), loadKg: p.loadKg === null ? null : lbToKg(100), calibrated: true, timesPerformed: 9 };
    }
    return s;
  };
  const loads = (s: SessionPlan) => prescriptionsOf(s).filter((p) => p.loadKg !== null).map((p) => Math.round(kgToLb(p.loadKg!)));

  it("picks the tier by the length of the break", () => {
    expect([13, 27].map(returnPlan)).toEqual([null, null]);
    expect([28, 55, 56, 182, 183].map((d) => returnPlan(d)!.cut)).toEqual([0.1, 0.1, 0.2, 0.2, 0.4]);
  });

  it("two to four weeks away stays one step down for one session", () => {
    const s = applyState(strength[0]!, { ...trained(), deloadRemaining: 0 }, ctx, { daysSinceLastStrength: 20 });
    expect(s.easeBack).toBeUndefined();
    expect(new Set(loads(s))).toEqual(new Set([95]));
    expect(recordSession(trained(), s, logSession(s, onTarget), ctx).state.easeBack).toBeUndefined();
  });

  for (const [days, lb, count, retest] of [[30, 90, 1, false], [100, 80, 2, false], [400, 60, 2, true]] as const) {
    it(`${days} days away: ${lb}% of the load and a set fewer for ${count} week(s)${retest ? ", then a benchmark" : ""}`, () => {
      let state = trained();
      const easier = count * perWeek;
      for (let i = 0; i < easier; i++) {
        const plan = strength[i]!;
        const s = applyState(plan, state, ctx, { daysSinceLastStrength: i === 0 ? days : 2 });
        expect(s.comeback).toBe(true);
        expect(s.deload).toBe(false);
        expect(s.easeBack).toEqual({ first: i === 0, cut: 1 - lb / 100 > 0.35 ? 0.4 : expect.closeTo(1 - lb / 100), left: easier - i, retest });
        expect(new Set(loads(s)), `session ${i + 1}`).toEqual(new Set([lb]));
        expect(benchmarks([s])).toBe(0);
        for (const [k, ss] of s.supersets.entries()) expect(ss.rounds).toBeLessThan(plan.supersets[k]!.rounds);
        state = recordSession(state, s, logSession(s, onTarget), ctx).state;
      }
      expect(state.easeBack).toBeUndefined();
      expect(state.deloadRemaining).toBe(0);
      const next = applyState(strength[easier]!, state, ctx, { daysSinceLastStrength: 2 });
      expect(next.comeback).toBe(false);
      expect(new Set(loads(next))).toEqual(new Set([lb]));
      const loaded = prescriptionsOf(next).filter((p) => p.loadType !== "time");
      expect(loaded.every((p) => p.benchmarkSet === retest)).toBe(true);
      if (retest) {
        const after = recordSession(state, next, logSession(next, onTarget), ctx).state;
        const p = after.exercises[loaded[0]!.exerciseId]!;
        expect(p).toMatchObject({ calibrated: true });
        expect(p.retest).toBeUndefined();
      }
    });
  }

  it("a very long break has no benchmark after it under 18", () => {
    const teen = makeContext(person({ age: 16 }), equipment);
    const s = applyState(strength[0]!, trained(), teen, { daysSinceLastStrength: 400 });
    expect(s.easeBack).toMatchObject({ cut: 0.4, retest: false });
  });
});
