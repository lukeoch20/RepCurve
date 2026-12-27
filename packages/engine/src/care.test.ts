import { getExercise } from "@repcurve/exercises";
import { kgToLb, lbToKg } from "@repcurve/shared";
import type { Equipment, Profile, TrainingLevel } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { firstTimeSetCap, returnPlan, returnSets } from "./care.js";
import { makeContext } from "./context.js";
import { planSessionWith } from "./generate.js";
import { coldTargetKg, startingPoint } from "./loads.js";
import { startWith } from "./entry.js";
import { freshProgress, withExposure } from "./progression.js";
import { applyState, beginReturn, initialTrainingState, prescriptionsOf, recordSession, resolveExercise, type TrainingState } from "./state.js";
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
const strengthOf = (ctx: ReturnType<typeof makeContext>, from: number, to: number): SessionPlan[] =>
  Array.from({ length: (to - from + 1) * ctx.template.length }, (_, i) => planSessionWith(ctx, (from - 1) * ctx.template.length + i)).filter((s) => s.kind === "strength");
const DAY = 86_400_000;
const load = (id: string, p: Partial<Profile>, level: TrainingLevel = "novice") => coldTargetKg(getExercise(id), person(p), level)!;

describe("first loads", () => {
  it("stop growing with body weight past BMI 30, and are untouched below it", () => {
    expect(load("goblet_squat", { bodyweightKg: 200 })).toBeCloseTo(load("goblet_squat", { bodyweightKg: 30 * 1.78 * 1.78 }));
    expect(load("goblet_squat", { bodyweightKg: 90 })).toBeCloseTo((load("goblet_squat", { bodyweightKg: 45 })) * 2);
  });

  it("scale with experience: 1, 1.2 and 1.4, and less for a first-timer or anyone under 18", () => {
    const base = load("goblet_squat", {});
    expect(load("goblet_squat", {}, "intermediate") / base).toBeCloseTo(1.2);
    expect(load("goblet_squat", {}, "advanced") / base).toBeCloseTo(1.4);
    for (const p of [{ trainingHistory: "never" as const }, { age: 15 }]) {
      expect(load("goblet_squat", p, "intermediate") / base, "lower compound").toBeCloseTo(0.7);
      expect(load("db_curl", p) / load("db_curl", {}), "isolation").toBeCloseTo(0.85);
      expect(load("db_floor_press", p) / load("db_floor_press", {}), "upper body").toBeCloseTo(0.85);
    }
  });

  it("are lower from 65 and lower again from 75, by the part of the body", () => {
    const share = (id: string, age: number) => load(id, { age }) / load(id, { age: 64 });
    for (const age of [65, 74]) {
      expect(share("db_floor_press", age)).toBeCloseTo(0.8);
      expect(share("goblet_squat", age)).toBeCloseTo(0.7);
      expect(share("db_calf_raise", age), "a leg isolation is still legs").toBeCloseTo(0.7);
    }
    expect(share("db_floor_press", 75)).toBeCloseTo(0.7);
    expect(share("db_calf_raise", 75)).toBeCloseTo(0.6);
  });

  const start = (id: string, kg: number[], p: Partial<Profile> = {}) => {
    const eq: Equipment = { ...equipment, dumbbells: { kind: "fixed", weights: kg, unit: "kg", pairs: true } };
    return startingPoint(getExercise(id), person(p), eq, "novice", [8, 12]);
  };

  it("round down, and use the lightest weight up to 25% over at the bottom of the range", () => {
    // 90 kg × 0.05 = 4.5 kg per dumbbell.
    expect(start("db_lateral_raise", [2, 4, 5])).toMatchObject({ loadKg: 4, tooHeavy: false });
    expect(start("db_lateral_raise", [5.5, 8])).toMatchObject({ loadKg: 5.5, targetReps: 8, tooHeavy: false });
    expect(start("db_lateral_raise", [6, 8]).tooHeavy).toBe(true);
  });
});

describe("what a first-time lifter starts on", () => {
  const kit = (weights: number[], extra: Partial<Equipment> = {}): Equipment => ({ ...equipment, dumbbells: { kind: "fixed", weights, unit: "lb", pairs: true }, ...extra });
  const starts = (id: string, p: Partial<Profile>, eq: Equipment = equipment, exercises: TrainingState["exercises"] = {}) => {
    const ctx = makeContext(person(p), eq);
    const s = startWith(getExercise(id), exercises, ctx, () => true);
    return s ? [s.exercise.id, s.insteadOf?.why] : null;
  };
  const never = { trainingHistory: "never" as const };

  it("is supported first on one leg, for everyone new", () => {
    for (const id of ["db_bulgarian_split_squat", "db_reverse_lunge"]) expect(starts(id, never), id).toEqual(["supported_split_squat", "entry"]);
    expect(starts("db_single_leg_rdl", never)).toEqual(["supported_staggered_hinge", "entry"]);
    expect(starts("db_reverse_lunge", {})).toEqual(["db_reverse_lunge", undefined]);
    expect(starts("goblet_squat", never)).toEqual(["goblet_squat", undefined]);
  });

  it("is the easiest version of squats, bridges and push-ups from 65 or BMI 35", () => {
    for (const p of [{ ...never, age: 65 }, { ...never, bodyweightKg: 35 * 1.78 * 1.78 }]) {
      expect(starts("goblet_squat", p)).toEqual(["sit_to_stand", "entry"]);
      expect(starts("db_glute_bridge", p)).toEqual(["glute_bridge", "entry"]);
      expect(starts("push_up", p)).toEqual(["incline_push_up", "entry"]);
    }
    expect(starts("goblet_squat", { age: 70 }), "trained before").toEqual(["goblet_squat", undefined]);
  });

  it("moves on once the easier version is unlocked, by two good sessions in a row", () => {
    const ctx = makeContext(person(never), equipment);
    const fresh = freshProgress(getExercise("supported_split_squat"), ctx);
    const once = withExposure(fresh, { clean: true, formBroke: false }, 1e12);
    const missed = withExposure(once, { clean: false, formBroke: false }, 1e12 + 3 * DAY);
    const again = withExposure(missed, { clean: true, formBroke: false }, 1e12 + 6 * DAY);
    const twice = withExposure(again, { clean: true, formBroke: false }, 1e12 + 9 * DAY);
    expect([once, missed, again, twice].map((p) => p.unlocked ?? false)).toEqual([false, false, false, true]);
    expect(starts("db_reverse_lunge", never, equipment, { supported_split_squat: again })![0]).toBe("supported_split_squat");
    expect(starts("db_reverse_lunge", never, equipment, { supported_split_squat: twice })![0]).toBe("db_reverse_lunge");
  });

  it("is something lighter when the lightest weight is too heavy, bands first", () => {
    const small = { bodyweightKg: 50, sex: "female" as const, ...never };
    const heavy = kit([15, 20]);
    const banded = kit([15, 20], { bands: ["light"] as unknown as Equipment["bands"] });
    expect(starts("db_lateral_raise", small, banded)).toEqual(["band_lateral_raise", "too_heavy"]);
    expect(starts("db_curl", small, banded)).toEqual(["band_curl", "too_heavy"]);
    expect(starts("db_lateral_raise", small, heavy)).toEqual(["unloaded_lateral_raise", "too_heavy"]);
    expect(starts("db_curl", small, heavy)).toEqual(["self_resisted_curl", "too_heavy"]);
    expect(starts("db_overhead_press", small, heavy)).toEqual(["unloaded_overhead_press", "too_heavy"]);
    expect(starts("db_overhead_triceps_extension", small, heavy)).toEqual(["wall_triceps_extension", "too_heavy"]);
    expect(starts("db_floor_press", small, heavy)).toEqual(["incline_push_up", "too_heavy"]);
  });

  it("is one set the first time, up to two the second, then as planned", () => {
    expect([0, 1, 2].map((n) => firstTimeSetCap(person(never), n))).toEqual([1, 2, Infinity]);
    expect(firstTimeSetCap(person(), 0)).toBe(Infinity);
    const ctx = makeContext(person({ ...never, minutesPerSession: 60 }), equipment);
    const plan = strengthOf(ctx, 2, 2)[0]!;
    let state = initialTrainingState();
    for (const most of [1, 2]) {
      const s = applyState(plan, state, ctx);
      expect(Math.max(...prescriptionsOf(s).map((p) => p.sets))).toBe(most);
      state = recordSession(state, s, logSession(s, onTarget), ctx).state;
    }
  });
});

describe("cardio for people 65 and over who never trained", () => {
  const sessions = (p: Partial<Profile>, intervalSessions = 0) => {
    const ctx = makeContext(person({ goal: "both", daysPerWeek: 4, trainingHistory: "never", ...p }), equipment);
    return Array.from({ length: 8 * ctx.template.length }, (_, i) => planSessionWith(ctx, i, { intervalSessions })).filter((s) => s.cardio);
  };
  const segments = (p: Partial<Profile>, n?: number) => sessions(p, n).flatMap((s) => s.cardio!.segments);
  const hard = (p: Partial<Profile>, n?: number) => new Set(segments(p, n).filter((s) => s.intent === "hard").map((s) => `${s.effort}/${s.maxEffort}`));

  it("builds up from 4 of 10 by interval sessions done", () => {
    expect(hard({ age: 65 })).toEqual(new Set(["4/5"]));
    expect(hard({ age: 65 }, 5)).toEqual(new Set(["4/5"]));
    expect(hard({ age: 65 }, 6)).toEqual(new Set(["5/6"]));
    expect(hard({ age: 65 }, 12)).toEqual(new Set(["6/7"]));
    expect(hard({ age: 64 })).toEqual(new Set(["8/undefined"]));
    expect(hard({ age: 70, trainingHistory: "regular" })).toEqual(new Set(["8/undefined"]));
  });

  it("never goes past the stage's effort in steady minutes, and stays low impact", () => {
    for (const [done, max] of [[0, 4], [6, 5], [12, 6]] as const) expect(Math.max(...segments({ age: 70 }, done).map((s) => s.effort))).toBeLessThanOrEqual(max);
    for (const s of sessions({ age: 70 })) {
      expect(s.cardio!.options).not.toContain("running");
      expect(s.cardio!.options).not.toContain("jump_rope");
    }
  });
});

describe("coming back after a break", () => {
  const ctx = makeContext(person(), equipment);
  const strength = strengthOf(ctx, 2, 5);
  /** Every exercise in the plan is known, at 100 lb. */
  const trained = (): TrainingState => {
    const s = { ...initialTrainingState(), strengthSessionsLogged: 30, deloadRemaining: 2 };
    for (const p of strength.flatMap(prescriptionsOf)) {
      s.exercises[p.exerciseId] = { ...freshProgress(getExercise(p.exerciseId), ctx), loadKg: p.loadKg === null ? null : lbToKg(100), calibrated: true, timesPerformed: 9 };
    }
    return s;
  };
  const loads = (s: SessionPlan) => new Set(prescriptionsOf(s).filter((p) => p.loadKg !== null).map((p) => Math.round(kgToLb(p.loadKg!))));

  it("picks the plan by the length of the break", () => {
    const row = (days: number, age = 40) => {
      const p = returnPlan(days, age);
      return p && [Math.round(p.cut * 100), p.share, p.sessions, p.reestimate];
    };
    expect(row(13)).toBeNull();
    for (const d of [14, 27]) expect(row(d), `${d}`).toEqual([0, null, 1, false]);
    for (const d of [28, 55]) expect(row(d), `${d}`).toEqual([10, 0.75, 2, false]);
    for (const d of [56, 111]) expect(row(d), `${d}`).toEqual([15, 0.75, 2, false]);
    for (const d of [112, 181]) expect(row(d), `${d}`).toEqual([20, 0.5, 3, false]);
    for (const d of [182, 364]) expect(row(d), `${d}`).toEqual([30, 0.5, 4, false]);
    expect(row(365)).toEqual([40, 0.5, 4, true]);
    expect([111, 112, 182, 365].map((d) => row(d, 65)![0]), "five points more from 65 after 16 weeks").toEqual([15, 25, 35, 45]);
  });

  it("rounds sets to the nearest, halves up, never to none", () => {
    expect([1, 2, 3, 4, 5].map((n) => returnSets(n, null))).toEqual([1, 2, 2, 3, 4]);
    expect([1, 2, 3, 4, 5].map((n) => returnSets(n, 0.75))).toEqual([1, 2, 2, 3, 4]);
    expect([1, 2, 3, 4, 5].map((n) => returnSets(n, 0.5))).toEqual([1, 1, 2, 2, 3]);
  });

  for (const [days, lb, count] of [[20, 100, 1], [30, 90, 2], [100, 85, 2], [150, 80, 3], [200, 70, 4]] as const) {
    it(`${days} days away: ${lb}% of the weight once, and fewer sets for ${count} good session(s) of each exercise`, () => {
      const plan = strength[0]!;
      let state = trained();
      for (let i = 0; i < count; i++) {
        const s = applyState(plan, state, ctx, { daysSinceLastStrength: i === 0 ? days : 2, now: 2e12 });
        expect(s.comeback).toBe(true);
        expect(s.deload).toBe(false);
        expect(s.easeBack).toMatchObject({ first: i === 0, left: count - i });
        expect(loads(s), `session ${i + 1}`).toEqual(new Set([lb]));
        expect(prescriptionsOf(s).some((p) => p.benchmarkSet)).toBe(false);
        for (const [k, ss] of s.supersets.entries()) expect(ss.rounds).toBeLessThanOrEqual(returnSets(plan.supersets[k]!.rounds, returnPlan(days, 33)!.share));
        state = recordSession(state, s, logSession(s, onTarget), ctx).state;
      }
      expect(state.deloadRemaining).toBe(0);
      const next = applyState(plan, state, ctx, { daysSinceLastStrength: 2 });
      expect(next.comeback).toBe(false);
      expect(loads(next)).toEqual(new Set([lb]));
      // The ones that weren't trained came down too, once.
      const other = Object.values(state.exercises).filter((p) => p.loadKg !== null && !prescriptionsOf(plan).some((x) => x.exerciseId === p.exerciseId));
      expect(new Set(other.map((p) => Math.round(kgToLb(p.loadKg!))))).toEqual(new Set([lb]));
    });
  }

  const back = (id: string, days: number, loadLb: number | null, weights: number[], p: Partial<Profile> = {}) => {
    const c = makeContext(person(p), { ...equipment, dumbbells: { kind: "fixed", weights, unit: "lb", pairs: true } });
    const known = { ...freshProgress(getExercise(id), c), loadKg: loadLb === null ? null : lbToKg(loadLb), targetReps: 10, repRange: [8, 12] as [number, number], timesPerformed: 9 };
    const state = beginReturn({ ...initialTrainingState(), exercises: { [id]: known } }, days, c);
    const now = state.exercises[resolveExercise(state, id)]!;
    return { id: now.exerciseId, lb: now.loadKg === null ? null : Math.round(kgToLb(now.loadKg)), repsOff: now.returning?.repsOff };
  };

  it("takes the nearest owned weight, the lighter of two as near, and never a heavier one", () => {
    expect(back("goblet_squat", 60, 40, [30, 36, 40]).lb).toBe(36); // 34 lb
    expect(back("goblet_squat", 60, 40, [30, 38, 40]).lb).toBe(30); // as near to both
  });

  it("takes a small cut in reps when no lighter weight is near, and a big one in weight or an easier exercise", () => {
    expect(back("goblet_squat", 30, 20, [10, 20])).toEqual({ id: "goblet_squat", lb: 20, repsOff: 3 });
    expect(back("goblet_squat", 150, 20, [10, 20])).toEqual({ id: "goblet_squat", lb: 10, repsOff: undefined });
    expect(back("db_curl", 200, 20, [20, 30])).toMatchObject({ id: "self_resisted_curl", lb: null });
    expect(back("push_up", 60, null, [20])).toEqual({ id: "push_up", lb: null, repsOff: 3 });
    expect(back("push_up", 150, null, [20]).id).toBe("incline_push_up");
  });

  it("after a year takes the lower of a fresh estimate and 60%, and never rounds above it", () => {
    const all = Array.from({ length: 40 }, (_, i) => (i + 1) * 5);
    const fresh = Math.floor(kgToLb(coldTargetKg(getExercise("goblet_squat"), person(), ctx.level)!) / 5) * 5;
    expect(back("goblet_squat", 400, 200, all).lb, "fresh estimate").toBe(fresh);
    expect(back("goblet_squat", 400, 30, all).lb, "60% of 30 lb is 18").toBe(15);
    expect(back("goblet_squat", 400, 40, all, { age: 70 }).lb, "55% of 40 lb is 22").toBe(20);
    expect(back("db_curl", 400, 25, [20, 25]).id, "20 lb is over 60% of 25").toBe("self_resisted_curl");
  });

  it("is one tier gentler after illness, injury or surgery, at least the 8 to 16 week one", () => {
    expect(returnPlan(13, 40, true)).toBeNull();
    // Under eight weeks off takes the 8 to 16 week tier.
    for (const d of [14, 30, 55]) expect(returnPlan(d, 40, true)).toEqual(returnPlan(56, 40));
    expect(returnPlan(60, 40, true)).toEqual(returnPlan(112, 40));
    expect(returnPlan(120, 70, true)).toEqual(returnPlan(182, 70));
    expect(returnPlan(200, 40, true)).toEqual(returnPlan(365, 40));
    expect(returnPlan(400, 40, true)).toEqual(returnPlan(400, 40));
  });

  it("isn't over until the sessions go well", () => {
    let state = trained();
    const first = applyState(strength[0]!, state, ctx, { daysSinceLastStrength: 30 });
    state = recordSession(state, first, logSession(first, (p) => ({ ...onTarget(p), rir: 0 })), ctx).state;
    const next = applyState(strength[0]!, state, ctx, { daysSinceLastStrength: 2 });
    expect(next.easeBack!.left).toBe(2);
  });
});
