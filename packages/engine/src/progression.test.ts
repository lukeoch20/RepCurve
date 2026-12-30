import { getExercise } from "@repcurve/exercises";
import { lbToKg } from "@repcurve/shared";
import type { Rir } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { benchmarkReady, calibrate, freshProgress, ladderNeighbour, judge, progressExercise, withExposure, type ExerciseProgress } from "./progression.js";
import { adjustableEquipment, referenceContext, sets } from "./testkit.js";

const ctx = referenceContext();
const lb = lbToKg;

function progress(exerciseId: string, patch: Partial<ExerciseProgress> = {}): ExerciseProgress {
  return { ...freshProgress(getExercise(exerciseId), ctx), ...patch };
}

describe("progression: loaded exercises", () => {
  const goblet = progress("goblet_squat", { loadKg: lb(20), repRange: [8, 15], targetReps: 10 });

  it("holds the weight and asks for one more rep mid-range", () => {
    const r = progressExercise(goblet, sets("goblet_squat", lb(20), [12, 11, 10], 2), ctx);
    expect(r.action).toBe("add_rep");
    expect(r.next.loadKg).toBeCloseTo(lb(20));
    expect(r.next.targetReps).toBe(11);
    expect(r.next.e1rmKg).toBeGreaterThan(0);
    expect(r.next.timesPerformed).toBe(1);
  });

  it("builds presses to 15 reps before a jump over 25%, then starts the new weight in the usual range", () => {
    // 10 to 15 lb is 50% more.
    let p = progress("db_overhead_press", { loadKg: lb(10), repRange: [6, 12], targetReps: 12 });
    let r = progressExercise(p, sets("db_overhead_press", lb(10), [12, 12, 12], 2), ctx);
    expect(r.action).toBe("widen_range");
    expect(r.next).toMatchObject({ repRange: [6, 15], targetReps: 13 });
    p = { ...r.next, rightStreak: 2 };
    r = progressExercise(p, sets("db_overhead_press", lb(10), [15, 15, 15], 2), ctx);
    expect(r.action).toBe("load_up");
    expect(r.next.repRange[1]).toBeLessThanOrEqual(15);
    expect(r.next.targetReps).toBe(6);
  });

  it("doesn't push presses past 15 or arm exercises past 20", () => {
    for (const [id, hi] of [["db_overhead_press", 15], ["db_lateral_raise", 20]] as const) {
      const p = progress(id, { loadKg: lb(10), repRange: [8, hi], targetReps: hi });
      const r = progressExercise(p, sets(id, lb(10), [hi, hi, hi], 2), ctx);
      expect(r.action).toBe("hold");
      expect(r.next.repRange[1]).toBe(hi);
    }
  });

  it("asks for one more rep however easy it was, short of the top", () => {
    const r = progressExercise(goblet, sets("goblet_squat", lb(20), [10, 10, 10], 4), ctx);
    expect(r.action).toBe("add_rep");
    expect(r.next.targetReps).toBe(11);
  });

  // The step from 20 lb is 22.5 lb on adjustable dumbbells (12.5% more) and 25 lb on the fixed ones (25%).
  const adj = referenceContext({ equipment: adjustableEquipment });
  const top = (rir: Rir | Rir[]) => sets("goblet_squat", lb(20), [15, 15, 15], rir);
  /** Sessions at the top of the range it takes to move up, logging each with `rir`. */
  const sessionsToMove = (start: ExerciseProgress, rirs: Rir[], c = adj): number => {
    let p = start;
    for (const [i, rir] of rirs.entries()) {
      const r = progressExercise(p, sets(p.exerciseId, p.loadKg, [15, 15, 15], rir), c, 3);
      if (r.action !== "hold") return i + 1;
      p = r.next;
    }
    return Infinity;
  };

  it("goes up after one easy session or two right ones when the step is 25% or less", () => {
    expect(sessionsToMove(goblet, [4, 4, 4])).toBe(1);
    expect(sessionsToMove(goblet, [2, 2, 2])).toBe(2);
    // An easy session counts towards the right ones.
    expect(sessionsToMove(goblet, [2, 4])).toBe(2);
    expect(sessionsToMove(goblet, [4], ctx)).toBe(1);
  });

  it("takes one more session when the step is over 25%", () => {
    const start = progress("goblet_squat", { loadKg: lb(10), repRange: [8, 15], targetReps: 15 });
    expect(sessionsToMove(start, [4, 4, 4], ctx)).toBe(2);
    expect(sessionsToMove(start, [2, 2, 2], ctx)).toBe(3);
    expect(sessionsToMove(start, [4, 2, 4], ctx)).toBe(3);
  });

  it("goes by the hardest set, and starts a new weight at the bottom of the range", () => {
    const first = progressExercise(goblet, top([4, 4, 2]), adj, 3);
    expect(first).toMatchObject({ action: "hold", next: { rightStreak: 1, easyStreak: 0 } });
    expect(first.reason).toMatch(/once more/);
    const second = progressExercise(first.next, top(2), adj, 3);
    expect(second.action).toBe("load_up");
    expect(second.next).toMatchObject({ targetReps: 8, rightStreak: 0, easyStreak: 0 });
    expect(second.next.loadKg).toBeCloseTo(lb(22.5));
  });

  it("starts the count again after a session short of the top", () => {
    const r = progressExercise({ ...goblet, rightStreak: 1 }, sets("goblet_squat", lb(20), [15, 14, 13], 2), adj, 3);
    expect(r).toMatchObject({ action: "add_rep", next: { rightStreak: 0 } });
  });

  it("moves nothing up when a set was skipped, the weight changed partway or nothing was said about how it felt", () => {
    expect(progressExercise({ ...goblet, rightStreak: 1 }, top(4).slice(0, 2), adj, 3).action).toBe("hold");
    const mixed = top(4).map((x, i) => (i === 0 ? { ...x, loadKg: lb(17.5) } : x));
    expect(progressExercise({ ...goblet, rightStreak: 1 }, mixed, adj, 3).action).toBe("hold");
    const silent = progressExercise({ ...goblet, rightStreak: 1 }, top(4).map((x) => ({ ...x, feel: null })), adj, 3);
    expect(silent).toMatchObject({ action: "hold", next: { rightStreak: 1, targetReps: goblet.targetReps } });
  });

  it("builds reps when the heaviest dumbbell is outgrown and there is no harder variant", () => {
    const p = progress("db_floor_press", { loadKg: lb(30), repRange: [8, 15], targetReps: 15, rightStreak: 1 });
    const r = progressExercise(p, sets("db_floor_press", lb(30), [15, 15, 15], 2), ctx);
    expect(r.action).toBe("widen_range");
    expect(r.next.repRange).toEqual([8, 18]);
    expect(r.next.targetReps).toBe(16);
  });

  it("says so when the user has outgrown their equipment", () => {
    const p = progress("db_floor_press", { loadKg: lb(30), repRange: [8, 30], targetReps: 30, rightStreak: 1 });
    const r = progressExercise(p, sets("db_floor_press", lb(30), [30, 30, 30], 2), ctx);
    expect(r.action).toBe("maxed_out");
    expect(r.reason).toMatch(/heavier dumbbells/);
    const again = progressExercise({ ...r.next, rightStreak: 1 }, sets("db_floor_press", lb(30), [30, 30, 30], 2), ctx);
    expect(again.action).toBe("hold");
  });

  it("keeps one-sided exercises at 12 reps per side and moves on to tempo", () => {
    const p = progress("single_arm_db_overhead_press", { loadKg: lb(30), repRange: [6, 12], targetReps: 12, rightStreak: 1 });
    const r = progressExercise(p, sets("single_arm_db_overhead_press", lb(30), [12, 12, 12], 2), ctx);
    expect(r.action).toBe("maxed_out");
    expect(r.next.repRange).toEqual([6, 12]);
  });

  it("brings a range saved above the cap back inside it", () => {
    const p = progress("single_arm_db_overhead_press", { loadKg: lb(30), repRange: [8, 30], targetReps: 28, rightStreak: 1 });
    const r = progressExercise(p, sets("single_arm_db_overhead_press", lb(30), [12, 12, 12], 2), ctx);
    expect(r.next.repRange).toEqual([8, 12]);
    expect(r.action).toBe("maxed_out");
  });

  it("goes one step down after a session that was too hard, lost form or fell short of the range", () => {
    const short = progressExercise(goblet, sets("goblet_squat", lb(20), [10, 9, 7], 2), ctx);
    const hard = progressExercise(goblet, sets("goblet_squat", lb(20), [10, 9, 8], [2, 1, 0]), ctx);
    const form = progressExercise(goblet, sets("goblet_squat", lb(20), [15, 15, 15], 4).map((x, i) => (i === 1 ? { ...x, feel: "form" as const } : x)), ctx);
    for (const r of [short, hard, form]) {
      expect(r.action).toBe("load_down");
      expect(r.next.loadKg).toBeCloseTo(lb(15));
      expect(r.next.targetReps).toBeGreaterThanOrEqual(8);
      expect(r.next.targetReps).toBeLessThanOrEqual(15);
    }
    expect(form.reason).toMatch(/form/);
  });

  it("follows the dumbbell the user actually finished with", () => {
    const logs = [
      ...sets("goblet_squat", lb(20), [6], 0),
      ...sets("goblet_squat", lb(15), [12, 12], 2).map((s) => ({ ...s, setIndex: s.setIndex + 1 })),
    ];
    const r = progressExercise(goblet, logs, ctx);
    expect(r.next.loadKg).toBeCloseTo(lb(15));
    expect(r.action).toBe("hold");
  });

  it("holds an exercise that hurt, a step lighter, and checks in before it next time instead of swapping it", () => {
    const r = progressExercise(goblet, sets("goblet_squat", lb(20), [10, 10], 2).map((s, i) => (i === 1 ? { ...s, painFlag: true } : s)), ctx);
    expect(r.action).toBe("pain");
    expect(r.next.exerciseId).toBe("goblet_squat");
    expect(r.next.loadKg).toBeCloseTo(lb(15));
    expect(r.next.painCheck).toBe(true);
    expect(r.reason).toMatch(/get it checked/);
  });

  it("doesn't add weight in the first pain-free session after pain", () => {
    const after = progress("goblet_squat", { loadKg: lb(20), repRange: [8, 15], targetReps: 15, rightStreak: 1, painCheck: true });
    const r = progressExercise(after, sets("goblet_squat", lb(20), [15, 15, 15], 2), referenceContext({ equipment: adjustableEquipment }));
    expect(r.action).toBe("hold");
    expect(r.next.loadKg).toBeCloseTo(lb(20));
    expect(r.next.painCheck).toBe(false);
  });
});

describe("progression: bodyweight and holds", () => {
  it("asks for seconds left, not reps, when a hold got no answer", () => {
    const p = progress("hollow_hold", { targetReps: 30 });
    const r = progressExercise(p, sets("hollow_hold", null, [30, 30], 2).map((s) => ({ ...s, feel: null })), ctx);
    expect(r.next.targetReps).toBe(30);
    expect(r.reason).toBe("Same target next time. Tell us how many seconds you had left after each hold.");
  });

  it("moves up the push-up ladder when the range is owned three times (push-ups are over 25% harder)", () => {
    const p = progress("incline_push_up", { repRange: [8, 25], targetReps: 25, rightStreak: 2 });
    const r = progressExercise(p, sets("incline_push_up", null, [25, 25, 25], 2), ctx);
    expect(r.action).toBe("ladder_up");
    expect(r.next.exerciseId).toBe("push_up");
    expect(r.next.targetReps).toBe(8);
    expect(r.next.loadKg).toBeNull();
  });

  it("steps down the ladder after a session that was too hard", () => {
    const p = progress("push_up", { repRange: [8, 20] });
    const r = progressExercise(p, sets("push_up", null, [6, 5, 4], 0), ctx);
    expect(r.action).toBe("ladder_down");
    // Knee push-ups are a parallel option, not a rung below push-ups.
    expect(r.next.exerciseId).toBe("incline_push_up");
  });

  it("builds push-ups to 25 before a rung that is over 25% harder", () => {
    const p = progress("incline_push_up", { repRange: [8, 20], targetReps: 20 });
    const r = progressExercise(p, sets("incline_push_up", null, [20, 20, 20], 2), ctx);
    expect(r.action).toBe("widen_range");
    expect(r.next).toMatchObject({ repRange: [8, 25], targetReps: 21 });
  });

  it("lengthens holds in 15-second steps", () => {
    const p = progress("hollow_hold", { repRange: [30, 60], targetReps: 60, rightStreak: 1 });
    const r = progressExercise(p, sets("hollow_hold", null, [60, 60], 2), ctx);
    expect(r.action).toBe("widen_range");
    expect(r.next.repRange).toEqual([30, 75]);
  });
});

describe("stand-ins for a weight that is too heavy", () => {
  it("lead back to the exercise they stand in for, at its lightest weight", () => {
    const fixed = referenceContext({ equipment: { ...adjustableEquipment, dumbbells: { kind: "fixed", weights: [20, 30], unit: "lb", pairs: true } } });
    const p = progress("db_curl", { loadKg: lb(20) });
    const down = progressExercise(p, sets("db_curl", lb(20), [4, 3], 0), fixed);
    expect(down).toMatchObject({ action: "ladder_down", next: { exerciseId: "self_resisted_curl", standsFor: "db_curl" } });
    let at = down.next;
    for (let i = 0; i < 3 && at.exerciseId === "self_resisted_curl"; i++) at = progressExercise(at, sets(at.exerciseId, null, [at.repRange[1], at.repRange[1]], 2), fixed).next;
    expect(at.exerciseId).toBe("db_curl");
    expect(at.loadKg).toBeCloseTo(lb(20));
  });
});

describe("ladder neighbours", () => {
  it("skips rungs the user can't do", () => {
    const custom = referenceContext();
    const ladder = custom.pool.byLadder.get("hpush_bw")!.filter((e) => e.id !== "incline_push_up");
    custom.pool.byLadder.set("hpush_bw", ladder);
    expect(ladderNeighbour(getExercise("wall_push_up"), custom, 1)?.id).toBe("push_up");
    expect(ladderNeighbour(getExercise("push_up"), custom, -1)?.id).toBe("wall_push_up");
  });

  it("only offers rungs that fit the equipment", () => {
    // Feet-elevated push-ups need a bench, which the reference user doesn't have.
    expect(ladderNeighbour(getExercise("push_up"), ctx, 1)).toBeNull();
  });
});

describe("benchmark calibration", () => {
  it("sets the working weight and rep target from the benchmark set", () => {
    const p = progress("goblet_squat", { loadKg: lb(20) });
    const r = calibrate(p, sets("goblet_squat", lb(20), [12, 10], 2), ctx);
    expect(r.action).toBe("calibrated");
    expect(r.next.loadKg).toBeCloseTo(lb(20));
    expect(r.next.targetReps).toBe(12);
    expect(r.next.calibrated).toBe(true);
    expect(r.reason).toBe("Benchmark: working weight 20 lb, aim for 12 reps.");
  });

  it("lengthens sets when the heaviest dumbbell is too light", () => {
    const p = progress("goblet_squat", { loadKg: lb(30) });
    const r = calibrate(p, sets("goblet_squat", lb(30), [20], 3), ctx);
    expect(r.next.exerciseId).toBe("goblet_squat");
    expect(r.next.repRange[1]).toBeGreaterThan(15);
    expect(r.performed.calibrated).toBe(true);
  });

  it("starts at the lightest dumbbell when even that is heavy", () => {
    const p = progress("db_overhead_press", { loadKg: lb(10) });
    const r = calibrate(p, sets("db_overhead_press", lb(10), [3], 0), ctx);
    expect(r.next.loadKg).toBeCloseTo(lb(10));
    expect(r.next.targetReps).toBe(8);
  });

  it("places bodyweight work on the right rung", () => {
    const easy = calibrate(progress("incline_push_up"), sets("incline_push_up", null, [20], 4), ctx);
    expect(easy.next.exerciseId).toBe("push_up");
    const hard = calibrate(progress("incline_push_up"), sets("incline_push_up", null, [3], 0), ctx);
    expect(hard.next.exerciseId).toBe("wall_push_up");
    const fits = calibrate(progress("knee_push_up"), sets("knee_push_up", null, [12], 2), ctx);
    expect(fits.next.exerciseId).toBe("knee_push_up");
    expect(fits.next.targetReps).toBe(12);
  });
});

describe("when benchmark sets come", () => {
  const DAY = 86_400_000;
  const T = Date.UTC(2026, 0, 5, 12);
  const e = getExercise("goblet_squat");
  const good = { clean: true, formBroke: false };
  const after = (sessions: number[]) => sessions.reduce((p, day) => withExposure(p, good, T + day * DAY), progress("goblet_squat"));
  const ready = (age: number, sessions: number[], today: number) => benchmarkReady(e, after(sessions), { age }, T + today * DAY);

  it("wait for good sessions and days, by age, and never come under 18", () => {
    expect(ready(40, [0, 3, 6], 6)).toBe(false);
    expect(ready(40, [0, 3, 6], 7)).toBe(true);
    expect(ready(40, [0, 7], 14)).toBe(false);
    expect(ready(70, [0, 3, 6], 13)).toBe(false);
    expect(ready(70, [0, 3, 6], 14)).toBe(true);
    expect(ready(80, [0, 5, 10, 15], 40)).toBe(false);
    expect(ready(80, [0, 5, 10, 15, 20], 21)).toBe(true);
    expect(ready(17, [0, 3, 6, 9, 12, 15], 60)).toBe(false);
  });

  it("count one session a day", () => {
    expect(after([0, 0, 0]).cleanCount).toBe(1);
  });

  it("hold off after a set with nothing left in reserve, until a good session", () => {
    const zero = judge(after([]), sets(e.id, lb(20), [10, 10], [2, 0]));
    expect(zero).toEqual({ clean: false, formBroke: true });
    const held = withExposure(after([0, 3, 6]), zero, T + 9 * DAY);
    expect(benchmarkReady(e, held, { age: 40 }, T + 10 * DAY)).toBe(false);
    expect(benchmarkReady(e, withExposure(held, good, T + 12 * DAY), { age: 40 }, T + 13 * DAY)).toBe(true);
  });

  it("hold off while something is unresolved or once the weight is set", () => {
    const p = after([0, 3, 6]);
    for (const patch of [{ painCheck: true }, { formBroke: true }, { calibrated: true }, { returning: { left: 1, share: 0.5 } }]) {
      expect(benchmarkReady(e, { ...p, ...patch }, { age: 40 }, T + 9 * DAY), JSON.stringify(patch)).toBe(false);
    }
  });
});
