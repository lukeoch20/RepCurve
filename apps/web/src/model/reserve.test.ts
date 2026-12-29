import { feelOf } from "@repcurve/engine";
import type { SetLog } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { RESERVE_OPTIONS, reserveLabel, setReserveLabel } from "./format";

describe("reps in reserve", () => {
  it("count 3+ as easy, 1 and 2 as on target and 0 as too much", () => {
    expect(RESERVE_OPTIONS.map((o) => [o.label, feelOf(o)])).toEqual([["0", "hard"], ["1", "right"], ["2", "right"], ["3+", "easy"]]);
  });

  it("are seconds for holds", () => {
    expect(RESERVE_OPTIONS.map((o) => reserveLabel(o.rir, "time"))).toEqual(["0", "5", "10", "15+"]);
  });

  it("read sets logged in the old words", () => {
    const old: [Pick<SetLog, "feel" | "rir">, string][] = [
      [{ feel: "easy", rir: 4 }, "3+ left"], [{ feel: "right", rir: 2 }, "2 left"], [{ feel: "hard", rir: 0 }, "0 left"],
      [{ feel: "form", rir: 0 }, "Form"], [{ feel: null, rir: 2 }, "–"], [{ rir: 1 }, "1 left"],
    ];
    for (const [s, label] of old) expect(setReserveLabel(s, "dumbbell_pair")).toBe(label);
  });
});
