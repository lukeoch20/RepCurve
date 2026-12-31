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
 * - A lift joins at the score so far, on its second real effort (its fifth when it joins others of
 *   its type), and one that's dropped for good leaves without moving the score. So a change of exercises
 *   never counts as a change in strength, and most of learning a new one doesn't either.
 * - The better of a lift's last two sessions counts, so one bad day doesn't either.
 */

/** Reps left at most for a set to count as a real effort. "3+" could be any number. */
const EFFORT_RIR = 2;
/** Real efforts before a lift counts: more for one that joins others like it, while it's being learned. */
const FIRST_EFFORTS = 2;
const LATER_EFFORTS = 5;
/** Sessions without a lift, while others of its type are trained, before it stops being averaged in. */
const LIFT_PATIENCE = 100;
/** The same for a type of movement, in sessions of any. */
const PATTERN_PATIENCE = 24;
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

/**
 * An average that things can join and leave without moving it: each joins at the level so far, and
 * when one leaves the rest carry on from where the average was. So only changes in what's being
 * trained count, never a change in what's trained. Levels are natural logs.
 */
class Average {
  private members = new Map<string, { level: (t: number) => number; shift: number; idle: number }>();
  private offset = 0;
  /** `patience`: how many sessions of the others something may miss before it leaves. */
  constructor(private patience: number) {}

  level(t: number): number | null {
    if (this.members.size === 0) return null;
    let sum = 0;
    for (const m of this.members.values()) sum += m.shift + m.level(t);
    return this.offset + sum / this.members.size;
  }
  /** Joins at the level so far. */
  join(key: string, level: (t: number) => number, t: number): void {
    if (this.members.has(key)) return;
    this.members.set(key, { level, shift: (this.level(t) ?? 0) - this.offset - level(t), idle: 0 });
  }
  /** What was trained in a session; returns what has left. Sessions, not days, so a break makes nothing leave. */
  trained(keys: ReadonlySet<string>, t: number): string[] {
    const gone: string[] = [];
    if (![...keys].some((k) => this.members.has(k))) return gone;
    for (const [key, m] of [...this.members]) {
      m.idle = keys.has(key) ? 0 : m.idle + 1;
      if (m.idle < this.patience) continue;
      const before = this.level(t)!;
      this.members.delete(key);
      this.offset += before - this.level(t)!;
      gone.push(key);
    }
    return gone;
  }
}

interface Lift {
  /** The best sets of its last two sessions that counted. The better one is what it's worth. */
  recent: Best[];
  /** Sessions that counted so far. */
  efforts: number;
  joined: boolean;
}

/** Follows the lifts at a body weight over time; `weight` says what it was at a moment. */
function tracker(weight: (t: number) => number) {
  const lifts = new Map<string, Lift>();
  const patterns = new Map<Pattern, Average>();
  const overall = new Average(PATTERN_PATIENCE);
  const value = (l: Lift, t: number) => Math.max(...l.recent.slice(-2).map((b) => worth(b, weight(t))));
  let seen = false;

  /** Adds a session's best sets; false when they don't move anything yet. */
  const add = (sets: Map<string, Done>, t: number): boolean => {
    if (sets.size === 0) return false;
    seen = true;
    let moved = false;
    const joinIn = (id: string, l: Lift, p: Pattern) => {
      const group = patterns.get(p) ?? new Average(LIFT_PATIENCE);
      patterns.set(p, group);
      group.join(id, (at) => Math.log(value(l, at)), t);
      overall.join(p, (at) => group.level(at)!, t);
      l.joined = true;
    };
    const settled: [string, Lift, Pattern][] = [];
    for (const [id, { exercise, best, effort }] of sets) {
      const l = lifts.get(id) ?? { recent: [], efforts: 0, joined: false };
      if (l.joined ? !effort && worth(best, weight(t)) <= value(l, t) : !effort) continue;
      lifts.set(id, l);
      l.recent = [...l.recent, best].slice(-2);
      l.efforts++;
      if (l.joined) moved = true;
      else if (l.efforts >= (patterns.has(exercise.pattern) ? LATER_EFFORTS : FIRST_EFFORTS)) settled.push([id, l, exercise.pattern]);
    }
    for (const [id, l, p] of settled) joinIn(id, l, p);
    // What has left starts afresh if it comes back. What was gained meanwhile already counted
    // through the others, so picking up from its old level would count it twice.
    const done = new Set(sets.keys());
    for (const group of patterns.values()) for (const id of group.trained(done, t)) lifts.delete(id);
    for (const p of overall.trained(new Set([...sets.values()].map((d) => d.exercise.pattern)), t)) {
      patterns.delete(p as Pattern);
      for (const id of lifts.keys()) if (findExercise(id)!.pattern === p) lifts.delete(id);
    }
    return moved || settled.length > 0;
  };
  return { add, level: (t: number) => overall.level(t), waiting: () => seen && overall.level(0) === null };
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
