import { CARDIO_MODALITIES, EXERCISES, ROUTINES, findDrill } from "@repcurve/exercises";
import { describe, expect, it } from "vitest";
import { poseFor } from "./StartPose";

describe("starting position drawings", () => {
  it("has one for every exercise that can be planned", () => {
    expect(EXERCISES.filter((e) => e.tier !== "retired" && !poseFor(e.id)).map((e) => e.id)).toEqual([]);
  });

  it("has one for every drill in a mobility routine", () => {
    const ids = ROUTINES.flatMap((r) => r.levels.flatMap((l) => l.items.flatMap((i) => i.options)));
    expect(ids.some((id) => findDrill(id))).toBe(true);
    expect(ids.filter((id) => !poseFor(id))).toEqual([]);
  });

  it("has one for every cardio activity", () => {
    expect(CARDIO_MODALITIES.filter((m) => !poseFor(m.id)).map((m) => m.id)).toEqual([]);
  });

  it("has none for an id it doesn't know", () => {
    expect(poseFor("no_such_exercise")).toBeNull();
  });
});
