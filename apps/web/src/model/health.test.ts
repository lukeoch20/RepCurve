import type { SessionPlan } from "@repcurve/engine";
import type { Equipment, Profile } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { INITIAL, reducer, type AppState } from "../store/reducer";
import { countLines, countsFrom } from "./counts";
import { answerAway, answerHealth, asksAway, asksHealth, clearedToTrain, holdReason } from "./health";
import { migrateCore } from "./migrate";
import { cardioReturn, newCore, planFor, todayPlan, weekSessions } from "./plan";
import { finishSession, logSet, nextUp, startSession } from "./session";
import type { Core, SessionRecord } from "./types";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 5, 12);
const older: Profile = {
  sex: "female", age: 70, heightCm: 165, bodyweightKg: 68, trainingHistory: "never", goal: "both",
  daysPerWeek: 4, minutesPerSession: 30, injuries: [], units: "lb",
};
const regular: Profile = { ...older, sex: "male", age: 40, heightCm: 178, bodyweightKg: 84, trainingHistory: "regular", goal: "strength_muscle", daysPerWeek: 3 };
const equipment: Equipment = {
  dumbbells: { kind: "adjustable", min: 5, max: 100, step: 5, unit: "lb", pairs: true }, treadmill: false, mat: true, abRoller: false, pullupBar: false, bench: true, bands: [],
};
const NO = { condition: false, symptoms: false, limited: false };
const app = (core: Core, history: SessionRecord[] = []): AppState => ({ ...INITIAL, ready: true, data: { core, active: null, history } });
const hasHard = (core: Core) => Array.from({ length: 12 }, (_, i) => planFor(core, i)).some((p) => p.cardio?.segments.some((s) => s.intent === "hard"));

function train(core: Core, history: SessionRecord[], now: number): { core: Core; history: SessionRecord[] } {
  let a = startSession(core, history, now, null);
  for (let ref = nextUp(a); ref; ref = nextUp(a)) {
    const p = [...a.plan.supersets.flatMap((s) => s.items), ...(a.plan.finisher ? [a.plan.finisher] : [])].find((x) => x.slot === ref.slot)!;
    a = logSet(a, ref, { loadKg: p.loadKg, reps: p.targetReps, rir: 2 }, core, now);
  }
  const r = finishSession(a, core, now);
  return { core: r.core, history: [...history, r.record] };
}

describe("health questions for people starting out at 65 or over", () => {
  const core = newCore(older, equipment, T0);

  it("are asked of them only", () => {
    expect(asksHealth(core)).toBe(true);
    expect(asksHealth(newCore({ ...older, age: 64 }, equipment, T0))).toBe(false);
    expect(asksHealth(newCore({ ...older, trainingHistory: "a_little" }, equipment, T0))).toBe(false);
  });

  it("keep intervals out until they're answered, and change nothing once all are no", () => {
    expect(hasHard(core)).toBe(false);
    const later = answerHealth(core, null, T0);
    expect(asksHealth(later)).toBe(false);
    expect(hasHard(later)).toBe(false);
    expect(holdReason(later)).toBeNull();
    const no = answerHealth(core, NO, T0);
    expect(hasHard(no)).toBe(true);
    expect(holdReason(no)).toBeNull();
  });

  it("stop any session after a yes, until a doctor has cleared them", () => {
    for (const k of ["condition", "symptoms", "limited"] as const) {
      const held = answerHealth(core, { ...NO, [k]: true }, T0);
      expect(holdReason(held)).toBe(k === "symptoms" ? "symptoms" : "health");
      const s = app(held);
      expect(reducer(s, { type: "start", now: T0, minutes: null })).toBe(s);
      expect(reducer(s, { type: "mobilityStart", routine: "hips", level: 0, block: false, now: T0 })).toBe(s);
      const free = reducer(s, { type: "cleared", now: T0 + DAY });
      expect(holdReason(free.data.core!)).toBeNull();
      expect(reducer(free, { type: "start", now: T0 + DAY, minutes: null }).data.active).not.toBeNull();
    }
  });

  it("survive a reload, and are asked again when they can't be read", () => {
    const held = answerHealth(core, { ...NO, limited: true }, T0);
    expect(holdReason(migrateCore(JSON.parse(JSON.stringify(held)))!)).toBe("health");
    expect(asksHealth(migrateCore({ ...held, health: { at: T0, answers: { condition: "?" } } })!)).toBe(true);
  });
});

describe("what kept you away", () => {
  let s = { core: newCore(regular, equipment, T0), history: [] as SessionRecord[] };
  for (let i = 0; i < 6; i++) s = train(s.core, s.history, T0 + i * 2 * DAY);
  const last = T0 + 10 * DAY;
  const weight = (core: Core, now: number) => todayPlan(core, s.history, now).easeBack;

  it("is asked after two weeks, once", () => {
    expect(asksAway(s.core, s.history, "strength", last + 13 * DAY)).toBe(false);
    const now = last + 15 * DAY;
    expect(asksAway(s.core, s.history, "strength", now)).toBe(true);
    const busy = answerAway(s.core, { reason: "busy" }, [], now);
    expect(asksAway(busy, s.history, "strength", now)).toBe(false);
    expect(holdReason(busy)).toBeNull();
    expect(weight(busy, now)).toMatchObject({ cut: 0 });
    // Still not back a fortnight later: the answer is stale.
    expect(asksAway(busy, s.history, "strength", now + 14 * DAY)).toBe(true);
  });

  it("starts gentler after illness or injury, and leaves out what loads the area", () => {
    const now = last + 15 * DAY;
    const back = answerAway(s.core, { reason: "medical", cleared: true }, ["shoulder"], now);
    expect(back.profile.injuries).toEqual(["shoulder"]);
    expect(weight(back, now)).toMatchObject({ cut: 0.15, medical: true });
    expect(weight(answerAway(s.core, { reason: "medical", cleared: true }, [], last + 60 * DAY), last + 60 * DAY)).toMatchObject({ cut: 0.2 });
    // The session logged takes the same cut, and the answer is used up by it.
    const done = train(back, s.history, now);
    expect(Object.values(done.core.state.exercises).some((p) => p.returning)).toBe(true);
    expect(asksAway(done.core, done.history, "strength", now + 20 * DAY)).toBe(true);
  });

  it("waits, for as long as it takes, for a go-ahead", () => {
    const now = last + 20 * DAY;
    const held = answerAway(s.core, { reason: "medical", cleared: false }, [], now);
    expect(holdReason(held)).toBe("away");
    expect(asksAway(held, s.history, "strength", now + 100 * DAY)).toBe(false);
    const state = app(held, s.history);
    expect(reducer(state, { type: "start", now, minutes: null })).toBe(state);
    const free = clearedToTrain(held, now + 100 * DAY);
    expect(holdReason(free)).toBeNull();
    expect(weight(free, now + 100 * DAY)).toMatchObject({ cut: 0.3, medical: true });
  });
});

describe("counts for sharing", () => {
  it("come from the log, with nothing personal in them", () => {
    let core = newCore(regular, equipment, T0);
    const history: SessionRecord[] = [];
    let a = startSession(core, history, T0, null);
    const ref = nextUp(a)!;
    const p = a.plan.supersets[0]!.items[0]!;
    a = logSet(a, ref, { loadKg: p.loadKg, reps: 8, rir: 0, feel: "hard" }, core, T0);
    a = logSet(a, { ...ref, setIndex: 1 }, { loadKg: p.loadKg! - 2, reps: 8, rir: 2, feel: "right", painFlag: true }, core, T0);
    const r = finishSession(a, core, T0);
    core = r.core;
    const raise = (action: "load_up" | "load_down", i: number): SessionRecord => ({ ...r.record, id: `x${i}`, index: i, sets: [], changes: [{ ...r.record.changes[0]!, action }] });
    const c = countsFrom([r.record, raise("load_up", 1), raise("load_down", 2), { ...r.record, id: "s", skipped: true }]);
    expect(c).toMatchObject({ strength: 3, dropped: 1, increases: 1, failedIncreases: 1, pain: { [p.exerciseId]: 1 } });
    const text = countLines(c).join("\n");
    expect(text).toContain("second session: yes");
    expect(text).not.toMatch(/2026|84|178/);
  });
});

describe("cardio after two weeks or more without any", () => {
  const start = newCore({ ...regular, goal: "both", daysPerWeek: 4 }, equipment, T0);
  const hardest = (p: SessionPlan) => Math.max(...p.cardio!.segments.map((s) => s.effort));
  /** Three weeks of training, stopping where the next session is of this kind and, for cardio, harder than an easy one. */
  const upTo = (kind: "strength" | "cardio") => {
    let s: { core: Core; history: SessionRecord[] } = { core: start, history: [] };
    let now = T0;
    for (let i = 0; i < 30; i++) {
      const plan = todayPlan(s.core, s.history, now);
      if (i >= 8 && plan.kind === kind && (kind === "strength" || hardest(plan) > 5)) break;
      s = train(s.core, s.history, now);
      now += 2 * DAY;
    }
    return { ...s, last: now - 2 * DAY };
  };

  it("starts with one steady, easy session, then carries on as planned", () => {
    const { core, history, last } = upTo("cardio");
    const lastCardio = Math.max(...history.filter((r) => r.kind === "cardio").map((r) => r.finishedAt));
    expect(hardest(todayPlan(core, history, lastCardio + 13 * DAY))).toBeGreaterThan(5);
    const back = todayPlan(core, history, last + 14 * DAY);
    expect(back.cardio).toMatchObject({ easeBack: true });
    expect(hardest(back)).toBeLessThanOrEqual(5);
    const after = train(core, history, last + 14 * DAY);
    expect(cardioReturn(after.history, last + 16 * DAY)).toBe(false);
  });

  it("still counts when strength comes first, and only the first cardio of the week is the easy one", () => {
    const { core, history, last } = upTo("strength");
    const now = last + 21 * DAY;
    const cardio = weekSessions(core, history, now).sessions.filter((s) => s.kind === "cardio" && s.status !== "done");
    expect(cardio.filter((s) => s.plan.cardio?.easeBack)).toHaveLength(Math.min(1, cardio.length));
    const after = train(core, history, now);
    expect(after.history.at(-1)!.kind).toBe("strength");
    expect(cardioReturn(after.history, now + DAY)).toBe(true);
  });

  it("isn't for someone who has just started", () => {
    expect(cardioReturn([], T0)).toBe(false);
  });
});
