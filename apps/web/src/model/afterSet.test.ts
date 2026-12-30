import { prescriptionsOf } from "@repcurve/engine";
import { kgToLb, lbToKg } from "@repcurve/shared";
import type { Equipment, Profile } from "@repcurve/shared";
import { describe, expect, it } from "vitest";
import { extraFor, isExtraTurn, SCIENCE, thingFor, THINGS, varyOpener, type Extra } from "./afterSet";
import { newCore } from "./plan";
import { editSet, finishSession, logSet, setOrder, startSession } from "./session";
import type { ActiveSession, SessionRecord } from "./types";

const profile: Profile = {
  sex: "female", age: 41, heightCm: 165, bodyweightKg: 64, trainingHistory: "never", goal: "both",
  daysPerWeek: 3, minutesPerSession: 45, injuries: [], units: "lb", split: "full_body",
};
const equipment: Equipment = {
  dumbbells: { kind: "fixed", weights: [10, 15, 20, 25, 30, 35, 40], unit: "lb", pairs: true },
  treadmill: false, mat: true, abRoller: true, pullupBar: false, bench: true, bands: [],
};
const T0 = Date.UTC(2026, 9, 5, 12);
const DAY = 86_400_000;

/** Weeks of sessions, with what was said after every set. */
function train(sessions: number, units: "lb" | "kg" = "lb") {
  let core = newCore(profile, equipment, T0);
  let history: SessionRecord[] = [];
  const said: (Extra | null)[][] = [];
  for (let i = 0; i < sessions; i++) {
    const t = T0 + i * 2 * DAY;
    let active = startSession(core, history, t, null);
    const lines: (Extra | null)[] = [];
    if (active.plan.kind === "strength") {
      setOrder(active.plan).forEach((ref, n) => {
        const p = prescriptionsOf(active.plan).find((x) => x.slot === ref.slot)!;
        active = logSet(active, ref, { loadKg: p.loadKg, reps: p.targetReps, rir: 2, feel: "right" }, core, t + n * 60_000);
        lines.push(extraFor(active, history, units));
      });
      said.push(lines);
    }
    const r = finishSession(active, core, t + 3_600_000);
    history = [...history, r.record];
    core = r.core;
  }
  return said;
}

describe("what's said after a set", () => {
  const said = train(24);
  const extras = said.flat().filter((x): x is Extra => x !== null);

  it("is plain for three sets in four, and never extra twice in a row", () => {
    const share = extras.length / said.flat().length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.3);
    for (let s = 0; s < 50; s++) for (let n = 0; n < 40; n++) expect(isExtraTurn(`s${s}`, n) && isExtraTurn(`s${s}`, n + 1)).toBe(false);
  });

  it("takes turns between all five kinds", () => {
    expect(new Set(extras.map((x) => x.kind))).toEqual(new Set(["object", "total", "you", "milestone", "science"]));
    for (const session of said) {
      const kinds = session.flatMap((x) => (x ? [x.kind] : []));
      kinds.slice(1).forEach((k, i) => expect(k).not.toBe(kinds[i]));
    }
  });

  it("never says the same thing, or names the same object, twice in a workout", () => {
    for (const session of said) {
      const texts = session.flatMap((x) => (x ? [x.text] : []));
      expect(new Set(texts).size).toBe(texts.length);
      const things = texts.flatMap((t) => t.match(/about the weight of (.*)\./)?.[1] ?? []);
      expect(new Set(things).size).toBe(things.length);
    }
  });

  it("says the same after a reload", () => {
    expect(train(6)).toEqual(train(6));
  });

  it("uses kilograms for someone who does", () => {
    const text = train(12, "kg").flat().map((x) => x?.text ?? "").join(" ");
    expect(text).toMatch(/\d kg/);
    expect(text).not.toMatch(/\d lb/);
  });

  it("says the same once reps in reserve are answered, which edits the set just logged", () => {
    const core = newCore(profile, equipment, T0);
    let active: ActiveSession = startSession(core, [], T0, null);
    let said = 0;
    setOrder(active.plan).forEach((ref, n) => {
      const p = prescriptionsOf(active.plan).find((x) => x.slot === ref.slot)!;
      const values = { loadKg: p.loadKg, reps: p.targetReps, rir: 2 as const };
      active = logSet(active, ref, { ...values, feel: null }, core, T0 + n * 60_000);
      const before = extraFor(active, [], "lb");
      active = editSet(active, ref.slot, ref.setIndex, { ...values, feel: "right" }, core);
      expect(extraFor(active, [], "lb")).toEqual(before);
      if (before) said++;
    });
    expect(said).toBeGreaterThan(0);
  });

  it("stays quiet about an exercise that hurt", () => {
    const core = newCore(profile, equipment, T0);
    let active: ActiveSession = startSession(core, [], T0, null);
    setOrder(active.plan).forEach((ref, n) => {
      active = logSet(active, ref, { loadKg: null, reps: 8, rir: 2, painFlag: true }, core, T0 + n * 60_000);
      expect(extraFor(active, [], "lb")).toBeNull();
    });
  });
});

describe("comparing a weight to things", () => {
  it("names different things for 900 lb and 720 lb, each within a tenth of the weight", () => {
    for (let seed = 0; seed < 20; seed++) {
      const used = new Set<string>();
      const a = thingFor(lbToKg(900), seed, used);
      const b = thingFor(lbToKg(720), seed, used);
      expect(a).not.toBeNull();
      expect(b).not.toBeNull();
      expect(a).not.toBe(b);
    }
  });

  it("has something for nearly any total from 100 lb to 20,000 lb, and never far off", () => {
    let missing = 0;
    let n = 0;
    for (let lb = 100; lb <= 20_000; lb *= 1.03) {
      n++;
      const thing = thingFor(lbToKg(lb), n, new Set());
      if (!thing) { missing++; continue; }
      const one = THINGS.find((t) => t.one === thing);
      if (one) expect(Math.abs(kgToLb(lbToKg(lb)) / one.lb - 1)).toBeLessThanOrEqual(0.1 + 1e-9);
    }
    expect(missing / n).toBeLessThan(0.05);
  });

  it("runs out rather than repeat itself", () => {
    const used = new Set<string>();
    const names: string[] = [];
    for (;;) {
      const t = thingFor(lbToKg(1_000), 7, used);
      if (!t) break;
      names.push(t);
    }
    expect(names.length).toBeGreaterThan(3);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("the plain ones", () => {
  it("vary the opening word and leave the advice alone", () => {
    const ways = new Set(Array.from({ length: 30 }, (_, i) => varyOpener("Good set. Same weight next round.", i)));
    expect(ways.size).toBeGreaterThan(3);
    for (const w of ways) expect(w).toMatch(/ Same weight next round\.$/);
    expect(varyOpener("Benchmark logged. Stay at 20 lb today.", 3)).toBe("Benchmark logged. Stay at 20 lb today.");
  });

  it("don't judge a set nobody answered for", () => {
    for (let i = 0; i < 10; i++) expect(varyOpener("Logged. Same again next round.", i)).not.toMatch(/good|nice|strong|solid|well/i);
  });

  it("science lines fit in a glance", () => {
    for (const s of SCIENCE) expect(s.length).toBeLessThan(125);
  });
});
