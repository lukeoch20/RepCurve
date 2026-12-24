import { lbToKg } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { adviseNextSet } from "./advice.js";
import { buildPrescription } from "./prescribe.js";
import { getExercise } from "@repcurve/exercises";
import { adjustableEquipment, referenceContext, sets } from "./testkit.js";

const ctx = referenceContext();
const lb = lbToKg;

const goblet = (benchmarkSet: boolean, loadLb = 20) =>
  buildPrescription({
    exercise: getExercise("goblet_squat"),
    slot: "A.squat",
    sets: 3,
    repRange: [8, 15],
    targetReps: 10,
    loadKg: lb(loadLb),
    benchmarkSet,
    units: "lb",
  });

describe("adviseNextSet", () => {
  it("has nothing to say before the first set", () => {
    expect(adviseNextSet(goblet(false), [], ctx).message).toBe("");
  });

  it("keeps the weight after a benchmark, however strong: the new one starts next session", () => {
    const a = adviseNextSet(goblet(true), sets("goblet_squat", lb(20), [12], 2), ctx);
    expect(a.loadKg).toBeCloseTo(lb(20));
    expect(a.targetReps).toBe(12);
    const strong = adviseNextSet(goblet(true), sets("goblet_squat", lb(20), [20], 4), ctx);
    expect(strong.loadKg).toBeCloseTo(lb(20));
    expect(strong.message).toMatch(/next session/);
  });

  it("drops a dumbbell after a grind", () => {
    const a = adviseNextSet(goblet(false), sets("goblet_squat", lb(20), [6], 0), ctx);
    expect(a.loadKg).toBeCloseTo(lb(15));
    expect(a.message).toMatch(/Drop to 15 lb/);
  });

  const adj = referenceContext({ equipment: adjustableEquipment });
  const cold = { ...goblet(false), coldStart: true };

  it("goes up once in a session, only from an estimated first weight that was easy at the top of the range", () => {
    const easy = sets("goblet_squat", lb(20), [15], 4);
    const up = adviseNextSet(cold, easy, adj);
    expect(up.loadKg).toBeCloseTo(lb(22.5));
    expect(up.targetReps).toBe(8);
    expect(up.message).toMatch(/Try 22.5 lb/);
    const again = [...easy, { ...easy[0]!, setIndex: 1, loadKg: lb(22.5) }];
    expect(adviseNextSet(cold, again, adj).loadKg).toBeCloseTo(lb(22.5));
    expect(adviseNextSet(goblet(false), easy, adj).loadKg, "a known weight waits for next session").toBeCloseTo(lb(20));
    expect(adviseNextSet(cold, sets("goblet_squat", lb(20), [15], 2), adj).loadKg, "right, not easy").toBeCloseTo(lb(20));
    expect(adviseNextSet(cold, sets("goblet_squat", lb(20), [14], 4), adj).loadKg, "short of the top").toBeCloseTo(lb(20));
    const light = { ...goblet(false, 10), coldStart: true };
    expect(adviseNextSet(light, sets("goblet_squat", lb(10), [15], 4), ctx).loadKg, "10 to 15 lb is over 25%").toBeCloseTo(lb(10));
  });

  it("goes down a step straight away when form breaks, and says what to do when nothing is lighter", () => {
    const form = adviseNextSet(cold, [{ ...sets("goblet_squat", lb(20), [15], 2)[0]!, feel: "form" }], ctx);
    expect(form.loadKg).toBeCloseTo(lb(15));
    expect(form.message).toMatch(/form/i);
    const lightest = adviseNextSet(goblet(false, 10), sets("goblet_squat", lb(10), [5], 0), ctx);
    expect(lightest.loadKg).toBeCloseTo(lb(10));
    expect(lightest.message).toMatch(/nothing lighter/);
  });

  it("changes nothing when nothing was said about how it felt", () => {
    const a = adviseNextSet(cold, [{ ...sets("goblet_squat", lb(20), [15], 2)[0]!, feel: null }], adj);
    expect(a.loadKg).toBeCloseTo(lb(20));
  });

  it("tells you to stop on pain", () => {
    const a = adviseNextSet(goblet(false), [{ ...sets("goblet_squat", lb(20), [8], 2)[0]!, painFlag: true }], ctx);
    expect(a.tone).toBe("stop");
  });

  it("sets bodyweight targets from a benchmark", () => {
    const p = buildPrescription({
      exercise: getExercise("incline_push_up"), slot: "A.horizontal_push", sets: 3, repRange: [8, 20],
      targetReps: 10, loadKg: null, benchmarkSet: true, units: "lb",
    });
    const a = adviseNextSet(p, sets("incline_push_up", null, [15], 3), ctx);
    expect(a.targetReps).toBe(16);
    expect(a.loadKg).toBeNull();
  });
});
