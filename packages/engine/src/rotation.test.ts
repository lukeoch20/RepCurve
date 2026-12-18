import { describe, expect, it } from "vitest";
import { generateProgram, rotationWeeks } from "./generate.js";
import { makeContext } from "./context.js";
import { weeklyVolume } from "./volume.js";
import { adjustableEquipment, referenceProfile } from "./testkit.js";

// RC-09: the audit fixture, a new lifter on four 20-minute days with adjustable dumbbells: three
// push/pull strength days and one cardio day, so push and pull alternate from week to week.
describe("the weekly summary covers the whole rotation (RC-09)", () => {
  const input = { profile: { ...referenceProfile, split: "push_pull" as const }, equipment: adjustableEquipment };

  it("averages weeks two and three of an alternating split", () => {
    const ctx = makeContext(input.profile, input.equipment);
    expect(ctx.split).toBe("push_pull");
    expect(rotationWeeks(ctx)).toBe(2);
    const program = generateProgram(input, { weeks: 3, createdAt: "t" });
    const n = ctx.template.length;
    const w2 = weeklyVolume(program.sessions.slice(n, 2 * n));
    const w3 = weeklyVolume(program.sessions.slice(2 * n, 3 * n));
    // The two weeks really do differ, and the summary is their average.
    expect(w2.chest).not.toBe(w3.chest);
    for (const m of ["quads", "chest", "back"] as const) expect(program.weeklyVolume[m]).toBeCloseTo((w2[m] + w3[m]) / 2);
    expect(program.explanation.join(" ")).toContain(`roughly ${(w2.quads + w3.quads) / 2} hard sets for quads, ${(w2.chest + w3.chest) / 2} for chest and ${(w2.back + w3.back) / 2} for back`);
  });

  it("describes one week for full body and for two-day plans", () => {
    for (const profile of [{ ...referenceProfile, split: "full_body" as const }, { ...referenceProfile, daysPerWeek: 2, split: "push_pull" as const }]) {
      const ctx = makeContext(profile, input.equipment);
      // Full body repeats every week; push/pull on two strength days does too.
      expect(rotationWeeks(ctx)).toBe(1);
      const program = generateProgram({ profile, equipment: input.equipment }, { weeks: 2, createdAt: "t" });
      expect(program.explanation.join(" ")).toMatch(/averages roughly [\d.]+ hard sets for quads/);
      expect(program.explanation.join(" ")).toContain("common planning range, not a threshold");
    }
  });
});
