import { loadFixtures } from "../../../../packages/engine/src/fixtures";
import { makeContext, simulateTraining } from "@repcurve/engine";
import { describe, expect, it } from "vitest";
import { strengthScore } from "./strength";
import { weightLog } from "./weightLog";
import type { Core, SessionRecord, WeightEntry } from "./types";

const DAY = 86_400_000;
const T0 = new Date(2026, 8, 7, 18).getTime();
const BW: WeightEntry[] = [{ at: T0 - DAY, kg: 80 }];

type S = [id: string, load: number | null, reps: number, rir?: 0 | 1 | 2 | 3 | 4];
function rec(day: number, sets: S[], extra: Partial<SessionRecord> = {}): SessionRecord {
  const t = T0 + day * DAY;
  return {
    id: `s${day}`, index: day, kind: "strength", name: "A", week: 1, startedAt: t, finishedAt: t, activeMinutes: 20,
    plan: {} as SessionRecord["plan"], changes: [], cardio: null, deload: false, comeback: false, skipped: false,
    sets: sets.map(([exerciseId, loadKg, reps, rir = 2], setIndex) => ({ exerciseId, slot: "A.x", setIndex, loadKg, reps, rir, at: t })),
    ...extra,
  };
}
const score = (h: SessionRecord[], w = BW, now = T0 + 1000 * DAY) => strengthScore(h, w, now);
const last = (h: SessionRecord[], w = BW) => score(h, w).points.at(-1)!.score;

const SQUAT: S = ["goblet_squat", 20, 10];
const PRESS: S = ["db_floor_press", 15, 10];
const ROW: S = ["one_arm_db_row", 20, 10];

describe("overall strength", () => {
  it("starts at 100 the second time a main lift is done", () => {
    expect(score([])).toEqual({ points: [], waiting: false });
    expect(score([rec(0, [SQUAT])])).toEqual({ points: [], waiting: true });
    expect(last([rec(0, [SQUAT]), rec(2, [["goblet_squat", 25, 10]])])).toBeCloseTo(100);
  });

  it("goes up by as much as the lifts do, whatever each one weighs", () => {
    const h = [rec(0, [SQUAT, PRESS]), rec(2, [SQUAT, PRESS]), rec(4, [["goblet_squat", 22, 10], ["db_floor_press", 16.5, 10]])];
    expect(last(h)).toBeCloseTo(110);
  });

  it("isn't moved by a new exercise, however heavy or light", () => {
    const h = [rec(0, [SQUAT]), rec(2, [SQUAT]), rec(4, [["goblet_squat", 24, 10]])];
    const before = last(h);
    for (const s of [["barbell_back_squat", 100, 5], ["push_up", null, 5], ["db_overhead_press", 2, 8]] as S[]) {
      expect(last([...h, ...[5, 6, 7, 8, 9].map((d) => rec(d, [s]))])).toBeCloseTo(before);
    }
  });

  it("counts a type of movement once, however many exercises it has", () => {
    const h = [0, 1, 2, 3, 4].map((d) => rec(d, [SQUAT, ["leg_press", 60, 10], PRESS]));
    const both = last([...h, rec(6, [["goblet_squat", 24.2, 10], ["leg_press", 72.6, 10], PRESS])]);
    expect(both).toBeCloseTo(110);
  });

  it("goes back to where it was after a dip, in whatever order the lifts return", () => {
    const h = [0, 2, 4].map((d) => rec(d, [SQUAT, PRESS, ROW]));
    const weak = (x: S): S => [x[0], x[1]! * 0.8, x[2]];
    const dip = [40, 42].flatMap((d) => [rec(d, [weak(SQUAT)]), rec(d + 1, [weak(PRESS), weak(ROW)])]);
    expect(last([...h, ...dip])).toBeCloseTo(80, 0);
    expect(last([...h, ...dip, rec(50, [SQUAT]), rec(51, [PRESS, ROW])])).toBeCloseTo(100);
  });

  it("doesn't drift when a movement or an exercise is dropped, or jump when it comes back", () => {
    const strong: S = ["goblet_squat", 28, 10];
    const start = [rec(0, [SQUAT, PRESS]), rec(2, [SQUAT, PRESS]), rec(4, [strong, PRESS])];
    const before = last(start);
    const pressOnly = Array.from({ length: 80 }, (_, i) => rec(6 + 3 * i, [PRESS]));
    for (const p of score([...start, ...pressOnly]).points.slice(2)) expect(p.score).toBeCloseTo(before);
    expect(last([...start, ...pressOnly, rec(300, [strong, PRESS])])).toBeCloseTo(before);
    const other = Array.from({ length: 30 }, (_, i) => rec(6 + 3 * i, [["leg_press", 60, 10], PRESS]));
    expect(last([...start, ...other, rec(300, [strong, PRESS])])).toBeCloseTo(before);
  });

  it("gives a dropped movement's share to the ones still trained", () => {
    const start = [0, 2].map((d) => rec(d, [SQUAT, PRESS]));
    const pressOnly = Array.from({ length: 30 }, (_, i) => rec(6 + 3 * i, [PRESS]));
    expect(last([...start, ...pressOnly, rec(200, [["db_floor_press", 16.5, 10]])])).toBeCloseTo(110);
  });

  it("doesn't stack up gains from learning one new exercise after another", () => {
    const ids = ["goblet_squat", "leg_press", "barbell_back_squat"];
    const h = [...ids, ...ids].flatMap((id, k) => [20, 20, 22, 22, 22, 22].map((load, i) => rec(k * 42 + i * 7, [[id, k > 2 ? 22 : load, 10]])));
    expect(Math.max(...score(h).points.map((p) => p.score))).toBeLessThan(111);
  });

  it("ignores one bad day, but not two", () => {
    const h = [rec(0, [SQUAT]), rec(2, [SQUAT])];
    const bad = rec(4, [["goblet_squat", 16, 10]]);
    expect(last([...h, bad])).toBeCloseTo(100);
    expect(last([...h, bad, rec(6, [["goblet_squat", 16, 10]])])).toBeCloseTo(80);
  });

  it("waits for a real effort, and never drops for an easy or unanswered set", () => {
    const easy = (load: number, d: number) => rec(d, [["goblet_squat", load, 10, 3]]);
    expect(score([easy(10, 0), easy(14, 2), easy(18, 4)])).toEqual({ points: [], waiting: true });
    const h = [easy(10, 0), rec(2, [SQUAT]), rec(4, [SQUAT])];
    expect(last(h)).toBeCloseTo(100);
    expect(last([...h, easy(12, 6), easy(12, 8)])).toBeCloseTo(100);
    const blank = (load: number, d: number) => {
      const r = rec(d, [["goblet_squat", load, 10]]);
      return { ...r, sets: r.sets.map((x) => ({ ...x, feel: null })) };
    };
    expect(score([blank(20, 0), blank(20, 2)])).toEqual({ points: [], waiting: true });
    expect(last([...h, blank(20, 6), blank(20, 8)])).toBeCloseTo(100);
    // Ten reps with more is proof of more, whatever was left.
    expect(last([...h, blank(30, 6)])).toBeGreaterThan(130);
  });

  it("leaves out lighter sessions, skipped ones, small lifts, core, bands and assisted moves", () => {
    const h = [rec(0, [SQUAT]), rec(2, [SQUAT])];
    const light: S = ["goblet_squat", 10, 10];
    const more = [
      rec(3, [light], { deload: true }), rec(4, [light], { deload: true }), rec(5, [light], { comeback: true }), rec(6, [light], { skipped: true }),
      ...[7, 8, 9].map((d) => rec(d, [["db_curl", d, 10], ["plank", null, d * 10], ["band_row", null, d], ["assisted_pull_up_machine", null, d]])),
    ];
    expect(score([...h, ...more]).points).toHaveLength(1);
    expect(score([rec(0, [["db_curl", 5, 10], ["band_row", null, 9]])])).toEqual({ points: [], waiting: false });
  });

  it("rises when the lifts hold while body weight falls, and falls when only weight is gained", () => {
    const h = [0, 2, 30].map((d) => rec(d, [SQUAT]));
    const lost = score(h, [...BW, { at: T0 + 20 * DAY, kg: 72 }]).points;
    // A point for the weigh-in itself, then the session.
    expect(lost.map((p) => p.bodyweightKg)).toEqual([80, 72, 72]);
    expect(lost.at(-1)!.score).toBeCloseTo(100 * (80 / 72) ** (2 / 3));
    expect(lost.at(-1)!.lifts).toBeCloseTo(100);
    expect(last(h, [...BW, { at: T0 + 20 * DAY, kg: 88 }])).toBeLessThan(100);
  });

  it("counts bodyweight moves by reps, whatever the body weight", () => {
    const h = [0, 2, 30].map((d) => rec(d, [["push_up", null, 10]]));
    expect(last(h, [...BW, { at: T0 + 20 * DAY, kg: 70 }])).toBeCloseTo(100);
    expect(last([...h, rec(32, [["push_up", null, 18]])])).toBeCloseTo((100 * 50) / 42);
  });

  it("copes with odd data: zero reps, unknown exercises, missing weights, any order", () => {
    const h = [rec(4, [["goblet_squat", 22, 10]]), rec(0, [SQUAT, ["goblet_squat", 90, 0], ["gone", 10, 10]]), rec(2, [SQUAT, ["goblet_squat", 0, 10], ["goblet_squat", null, 10]])];
    const p = score(h).points;
    expect(p.map((x) => x.t)).toEqual([T0 + 2 * DAY, T0 + 4 * DAY]);
    expect(p.at(-1)!.score).toBeCloseTo(110);
  });
});

describe("the weights the score uses", () => {
  const core = (extra: Partial<Core>) => ({ startedAt: new Date(T0).toISOString(), profile: { bodyweightKg: 72 }, ...extra }) as Core;
  const now = T0 + 30 * DAY;
  it("always ends at the weight shown, even when another phone changed only one of them", () => {
    expect(weightLog(core({}), now)).toEqual([{ at: T0, kg: 72 }]);
    const mixed = core({ healthWeight: { typedKg: 80, log: [{ at: T0 + 10 * DAY, kg: 72 }] }, weights: [{ at: T0, kg: 80 }, { at: T0 + 20 * DAY, kg: 90 }] });
    expect(weightLog(mixed, now).at(-1)!.kg).toBe(72);
    expect(weightLog(core({ weights: [{ at: T0, kg: 80 }, { at: now + 90 * DAY, kg: 200 }] }), now).at(-1)).toEqual({ at: now, kg: 72 });
  });
});

describe.each(loadFixtures().filter((f) => !/no_bar|bodyweight/.test(f.name)))("overall strength over 26 simulated weeks: $name", (fx) => {
  const ctx = makeContext(fx.profile, fx.equipment);
  const days = ctx.template.length;
  const run = (ceiling: number) => {
    const sim = simulateTraining(ctx, 26, { ceiling, timeConstantWeeks: 6, startMultiple: 1.6 });
    const history = sim.sessions.map((s, i): SessionRecord => ({
      ...rec((i * 7) / days, []), kind: s.plan.kind === "strength" ? "strength" : "cardio", deload: s.plan.deload, comeback: s.plan.comeback,
      sets: s.logs.map((l) => ({ ...l, at: 0 })),
    }));
    return strengthScore(history, [{ at: 0, kg: fx.profile.bodyweightKg }], Number.MAX_SAFE_INTEGER).points;
  };
  it("follows the strength the lifter really gained", () => {
    const end = (c: number) => run(c).at(-1)!.score;
    // First weights start light and climb for weeks; none of that is strength.
    expect(end(0)).toBeGreaterThan(98);
    expect(end(0)).toBeLessThan(102);
    // What was gained before the first real efforts isn't seen, so it reads low, never high.
    expect(end(0.35)).toBeGreaterThan(110);
    expect(end(0.35)).toBeLessThan(136);
  });
});
