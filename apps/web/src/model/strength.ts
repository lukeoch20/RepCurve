import { findExercise } from "@repcurve/exercises";
import { e1RM } from "@repcurve/shared";
import type { Exercise, Pattern } from "@repcurve/shared";
import type { SessionRecord, WeightEntry } from "./types";
import { weightAt } from "./weightLog";

/**
 * Overall strength: every main lift in one number, for the person's body weight. 100 is where they
 * started and 110 is 10% stronger. It only compares someone with themselves. The reasoning and
 * sources are in docs/EVIDENCE.md, section 17.
 *
 * - Each lift is followed against itself, so a dumbbell press and a leg press can be combined.
 * - Weights lifted are divided by body weight to the power 2/3, the usual scaling for strength.
 *   Bodyweight moves count by reps, since they already are strength for your weight.
 * - Each kind of movement (squat, hinge, press, overhead press, row, pull-down) counts the same,
 *   however many exercises it has. Curls, raises and core work are left out: one step up in
 *   dumbbell on a small lift is a big jump that says little about overall strength.
 * - Only a set that was a real effort (2 or fewer reps left) shows how strong someone is. An easier
 *   one, or one logged without saying, shows they're at least that strong: it can raise the score,
 *   never lower it. First weights are light on purpose, and without this rule working up to the
 *   right ones would look like getting 25 to 55% stronger (measured on simulated training).
 * - A lift joins on its second real effort, at the score so far. So a new exercise never moves the
 *   score by itself.
 * - The better of a lift's last two sessions counts, so one bad day doesn't either.
 */

/** Reps left at most for a set to count as a real effort. "3+" could be any number. */
const EFFORT_RIR = 2;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Lifts not done for a while fade from the average rather than dropping out at once. */
const FRESH_MS = 14 * DAY_MS;
const HALF_LIFE_MS = 28 * DAY_MS;
export const WEIGHT_EXPONENT = 2 / 3;

const MAIN: ReadonlySet<Pattern> = new Set<Pattern>(["squat", "hinge", "horizontal_push", "vertical_push", "row", "vertical_pull"]);

export interface StrengthPoint {
  t: number;
  /** 100 at the start. */
  score: number;
  /** The same without body weight taken into account. */
  lifts: number;
  bodyweightKg: number;
}

export interface Strength {
  /** After each session that moved it, and each change in body weight since the first. Oldest first. */
  points: StrengthPoint[];
  /** A main lift has been done, but none has had two real efforts yet. */
  waiting: boolean;
}

/** A best set: the weight added, the share of body weight moved, and the reps as a multiple (Epley). */
interface Best {
  loadKg: number;
  share: number;
  reps: number;
}

/** What a set is worth at a body weight. Only ever compared with the same exercise. */
function worth(b: Best, bodyweightKg: number): number {
  return b.share > 0 ? (b.share + b.loadKg / bodyweightKg) * b.reps : (b.loadKg * b.reps) / bodyweightKg ** WEIGHT_EXPONENT;
}

/**
 * Whether a lift's logs say how strong someone is. Not for bands, or pull-ups with help: how strong
 * the band was, or how much help they had, isn't logged.
 */
function counts(e: Exercise): boolean {
  return MAIN.has(e.pattern) && !e.assisted && e.loadType !== "band" && e.loadType !== "time" && (e.loadType !== "bodyweight" || (e.bodyweightFraction ?? 0) > 0);
}

interface Done {
  exercise: Exercise;
  best: Best;
  /** One of the sets was a real effort, so `best` is how strong they were, not just the least they could do. */
  effort: boolean;
}

/** The best set of each main lift in a session. None for a planned lighter session: it isn't a test. */
function bestSets(r: SessionRecord, bodyweightKg: number): Map<string, Done> {
  const out = new Map<string, Done>();
  if (r.kind !== "strength" || r.skipped || r.deload || r.comeback) return out;
  for (const s of r.sets) {
    const e = findExercise(s.exerciseId);
    if (!e || !counts(e) || !(s.reps > 0)) continue;
    const own = e.loadType === "bodyweight";
    const loadKg = s.loadKg ?? 0;
    if (!own && !(loadKg > 0)) continue;
    const said = s.feel !== null;
    const best: Best = { loadKg, share: own ? e.bodyweightFraction! : 0, reps: e1RM(1, s.reps, said ? s.rir : 0) };
    const cur = out.get(e.id);
    const better = !cur || worth(best, bodyweightKg) > worth(cur.best, bodyweightKg);
    out.set(e.id, { exercise: e, best: better ? best : cur.best, effort: (cur?.effort ?? false) || (said && s.rir <= EFFORT_RIR) });
  }
  return out;
}

interface Lift {
  pattern: Pattern;
  /** The best sets of its last two sessions. */
  recent: Best[];
  /** What it was worth when it joined, and the level (log scale) it joined at. */
  base: number;
  entry: number;
  at: number;
}

const freshness = (at: number, t: number) => 0.5 ** (Math.max(0, t - at - FRESH_MS) / HALF_LIFE_MS);

function average(xs: { level: number; weight: number }[]): number | null {
  const total = xs.reduce((n, x) => n + x.weight, 0);
  return total > 0 ? xs.reduce((n, x) => n + x.level * x.weight, 0) / total : null;
}

/** Follows the lifts at a body weight over time; `weight` says what it was at a moment. */
function tracker(weight: (t: number) => number) {
  const lifts = new Map<string, Lift>();
  const first = new Map<string, Best>();
  let seen = false;
  const value = (recent: Best[], t: number) => Math.max(...recent.map((b) => worth(b, weight(t))));
  const patternLevel = (p: Pattern, t: number): { level: number; weight: number } | null => {
    const mine = [...lifts.values()].filter((l) => l.pattern === p);
    const level = average(mine.map((l) => ({ level: l.entry + Math.log(value(l.recent, t) / l.base), weight: freshness(l.at, t) })));
    return level === null ? null : { level, weight: Math.max(...mine.map((l) => freshness(l.at, t))) };
  };
  const level = (t: number): number | null => average([...MAIN].map((p) => patternLevel(p, t)).filter((x) => x !== null));

  /** Adds a session's best sets; false when they don't move anything yet. */
  const add = (sets: Map<string, Done>, t: number): boolean => {
    let moved = false;
    const joining: [string, Lift][] = [];
    for (const [id, { best, effort }] of sets) {
      const l = lifts.get(id);
      if (!l || (!effort && worth(best, weight(t)) <= value(l.recent, t))) continue;
      l.recent = [l.recent[l.recent.length - 1]!, best];
      l.at = t;
      moved = true;
    }
    for (const [id, { exercise, best, effort }] of sets) {
      if (lifts.has(id)) continue;
      seen = true;
      if (!effort) continue;
      const before = first.get(id);
      if (!before) {
        first.set(id, best);
        continue;
      }
      const recent = [before, best];
      joining.push([id, { pattern: exercise.pattern, recent, base: value(recent, t), entry: patternLevel(exercise.pattern, t)?.level ?? level(t) ?? 0, at: t }]);
    }
    for (const [id, l] of joining) lifts.set(id, l);
    return moved || joining.length > 0;
  };
  return { add, level, waiting: () => seen && lifts.size === 0 };
}

/** The overall strength score over time. `weights` is every body weight known, oldest first (weightLog). */
export function strengthScore(history: SessionRecord[], weights: WeightEntry[], now: number): Strength {
  const kg = (t: number) => weightAt(weights, t);
  const sessions = history.filter((r) => Number.isFinite(r.finishedAt)).sort((a, b) => a.finishedAt - b.finishedAt);
  const relative = tracker(kg);
  // The lifts alone: the same sums at one body weight throughout.
  const alone = tracker(() => weights[0]!.kg);
  const points: StrengthPoint[] = [];
  const mark = (t: number) => {
    const a = relative.level(t);
    const b = alone.level(t);
    if (a === null || b === null) return;
    const p = { t, score: 100 * Math.exp(a), lifts: 100 * Math.exp(b), bodyweightKg: kg(t) };
    if (points[points.length - 1]?.t === t) points.pop();
    points.push(p);
  };
  const changes = weights.filter((w) => w.at <= now);
  let next = 0;
  const weighIns = (until: number) => {
    for (; next < changes.length && changes[next]!.at <= until; next++) {
      const last = points[points.length - 1];
      if (last && kg(changes[next]!.at) !== last.bodyweightKg) mark(changes[next]!.at);
    }
  };
  for (const r of sessions) {
    weighIns(r.finishedAt);
    const moved = relative.add(bestSets(r, kg(r.finishedAt)), r.finishedAt);
    alone.add(bestSets(r, weights[0]!.kg), r.finishedAt);
    if (moved) mark(r.finishedAt);
  }
  weighIns(now);
  return { points, waiting: relative.waiting() };
}
