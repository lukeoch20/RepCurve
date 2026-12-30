import { describe, expect, it } from "vitest";
import type { Prescription, SessionPlan } from "@repcurve/engine";
import { dose, doseGuide } from "./doseGuide";

const p = (x: Partial<Prescription>) => ({ sets: 2, targetReps: 10, loadType: "bodyweight", loadKg: null, unilateral: false, ...x }) as Prescription;
const plan = (groups: Prescription[][], finisher: Prescription | null = null) =>
  ({ supersets: groups.map((items, i) => ({ label: String.fromCharCode(65 + i), items })), finisher }) as unknown as SessionPlan;

describe("the sets and reps guide", () => {
  it("explains everything a mixed workout shows, in its own numbers", () => {
    const lines = doseGuide(plan([
      [p({ loadType: "dumbbell_pair", loadKg: 9 }), p({ unilateral: true, targetReps: 8 })],
      [p({ loadType: "time", targetReps: 30 })],
    ]));
    expect(lines).toEqual([
      "2 × 10 means two sets of 10 reps.",
      "A rep is one full movement. A set is a group of reps.",
      "A1 and A2 are a pair. Do one set of each in the order shown.",
      '"Each" means the weight of one dumbbell.',
      "8/side means 8 reps on each side.",
      "2 × 30 s means two 30-second holds.",
    ]);
  });

  it("leaves out what a workout doesn't use", () => {
    expect(doseGuide(plan([[p({ sets: 1, targetReps: 12 })]]))).toEqual([
      "1 × 12 means one set of 12 reps.",
      "A rep is one full movement. A set is a group of reps.",
    ]);
  });

  it("covers a workout of one-sided holds", () => {
    const side = p({ loadType: "time", targetReps: 20, unilateral: true, sets: 1 });
    expect(dose(side)).toBe("1 × 20 s/side");
    expect(doseGuide(plan([[side]]))).toEqual(["20 s/side means 20 seconds on each side.", "1 × 20 s means one 20-second hold."]);
  });

  it("uses the pair that's there, even when the first exercise stands alone", () => {
    expect(doseGuide(plan([[p({})], [p({}), p({})]]))).toContain("B1 and B2 are a pair. Do one set of each in the order shown.");
  });
});
