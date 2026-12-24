import type { Equipment, Profile } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { easeBackLeft } from "./format";
import { migrateCore } from "./migrate";
import { newCore } from "./plan";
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
  it("lasts its full two weeks in the app, across saving and reloading, then a benchmark follows", () => {
    let s = { core: newCore(profile, equipment, T0), history: [] as SessionRecord[] };
    let now = T0;
    for (let i = 0; i < 9; i++, now += 2 * DAY) s = train(s.core, s.history, now);
    now += 300 * DAY;
    let easier = 0;
    for (; easier < 12; easier++, now += 2 * DAY) {
      const plan = todayPlan(s.core, s.history, now);
      if (!plan.easeBack) break;
      expect(plan.easeBack.first).toBe(easier === 0);
      s = train(s.core, s.history, now);
      s.core = migrateCore(JSON.parse(JSON.stringify(s.core)))!;
    }
    expect(easier).toBe(6);
    expect(todayPlan(s.core, s.history, now).supersets.flatMap((x) => x.items).some((p) => p.benchmarkSet)).toBe(true);
  });

  it("drops an unreadable count, and says what comes next", () => {
    const core = newCore(profile, equipment, T0);
    expect(migrateCore({ ...core, state: { ...core.state, easeBack: { left: "x" } } })!.state.easeBack).toBeUndefined();
    expect(easeBackLeft({ first: true, cut: 0.2, left: 6, retest: false })).toBe("5 more easier sessions after this one: then the weights build again from what you lift.");
    expect(easeBackLeft({ first: false, cut: 0.4, left: 1, retest: true })).toBe("This is the last easier session: a benchmark set then finds your working weights again.");
  });
});
