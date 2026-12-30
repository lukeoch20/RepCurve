import { STARTING_LOAD_RATIO, getExercise } from "@repcurve/exercises";
import { e1RM, formatLoad, nextOwnedLoad, prevOwnedLoad, repsAtLoad, roundDownToOwned } from "@repcurve/shared";
import type { Exercise, Feel, Profile, Rir, SetLog } from "@repcurve/shared";
import { MAX_OVER, UNLOCK_SESSIONS, benchmarkGate, repsBeforeBigStep } from "./care.js";
import type { EngineContext } from "./context.js";
import { lighterOptions } from "./entry.js";
import { isLoaded, repRangeFor, startingLoadKg, startingPoint } from "./loads.js";
import { TARGET_RIR, clamp, defaultTargetReps, maxRepsFor } from "./prescribe.js";

/** Everything the engine remembers about one exercise between sessions. */
export interface ExerciseProgress {
  exerciseId: string;
  /** kg per dumbbell; null for bodyweight, band and time exercises. */
  loadKg: number | null;
  repRange: [number, number];
  targetRir: Rir;
  /** Reps (or seconds) each set is pre-filled with next time. */
  targetReps: number;
  /** Estimated 1RM from the most recent session, kg per dumbbell. */
  e1rmKg: number | null;
  /** Best estimated 1RM ever seen, kg per dumbbell. */
  bestE1rmKg: number | null;
  /** True once a benchmark set has set this exercise's working weight. */
  calibrated: boolean;
  timesPerformed: number;
  /** Set once the user has outgrown every progression their equipment allows on this exercise. */
  maxedOut?: boolean;
  /** Sessions in a row with every set at the top of the rep range that felt easy. */
  easyStreak?: number;
  /** Sessions in a row with every set at the top of the rep range that felt easy or right. */
  rightStreak?: number;
  /** Good sessions (every set done, in the range, felt easy or right, no pain or lost form): in a row, and in all. */
  cleanStreak?: number;
  cleanCount?: number;
  /** Epoch ms of the first and the latest good session. One a day counts. */
  firstCleanAt?: number;
  lastCleanAt?: number;
  /** An easier entry version that has gone well enough to move on from. */
  unlocked?: boolean;
  /** Form broke down or nothing was left in reserve, and no good session since. */
  formBroke?: boolean;
  /** The exercise this one stands in for while that one is too heavy: outgrowing this leads back to it. */
  standsFor?: string;
  /** Coming back after a break: good sessions still to do at reduced sets (see returnSets), with this many fewer reps. */
  returning?: { left: number; share: number | null; repsOff?: number };
  /**
   * Set when a set hurt. Next time the app checks in before the exercise, and nothing gets
   * heavier or harder until a session goes by without pain.
   */
  painCheck?: boolean;
}

export type ProgressionAction =
  | "hold"
  | "add_rep"
  | "load_up"
  | "ladder_up"
  | "widen_range"
  | "load_down"
  | "ladder_down"
  | "stall_noted"
  | "calibrated"
  | "pain"
  | "maxed_out";

export interface ProgressionResult {
  /** What to do next time. Its exerciseId differs from the input on ladder moves. */
  next: ExerciseProgress;
  /** Updated record for the exercise that was performed. Equal to `next` unless the exercise changed. */
  performed: ExerciseProgress;
  action: ProgressionAction;
  reason: string;
}

export function freshProgress(e: Exercise, ctx: EngineContext): ExerciseProgress {
  const repRange = repRangeFor(e, ctx.level);
  const { loadKg, targetReps } = startingPoint(e, ctx.profile, ctx.equipment, ctx.level, repRange);
  return {
    exerciseId: e.id,
    loadKg,
    repRange,
    targetRir: TARGET_RIR,
    targetReps,
    e1rmKg: null,
    bestE1rmKg: null,
    calibrated: false,
    timesPerformed: 0,
  };
}

/**
 * Progress from a weight someone says they've used lately, for `reps` reps: that weight where they own it
 * and the reps fit the range, else the heaviest lighter one that should. Never above what they entered.
 * Null when it can't be used (not a weighted exercise, or everything they own is heavier).
 */
export function progressFromRecent(e: Exercise, loadKg: number, reps: number, ctx: EngineContext): ExerciseProgress | null {
  const fresh = freshProgress(e, ctx);
  const owned = ctx.loadsFor(e).filter((w) => w <= loadKg + 1e-6);
  if (!isLoaded(e) || owned.length === 0 || !(reps >= 1)) return null;
  const [lo, hi] = fresh.repRange;
  // What they entered is taken as a normal working set, with a couple of reps left.
  const e1 = e1RM(loadKg, reps, TARGET_RIR);
  const capacity = (w: number) => (Math.abs(w - loadKg) < 1e-6 ? reps : repsAtLoad(e1, w) - TARGET_RIR);
  const fit = owned.filter((w) => capacity(w) >= lo).at(-1) ?? owned[0]!;
  return { ...fresh, loadKg: fit, targetReps: clamp(capacity(fit), lo, hi) };
}

/** Nearest exercise up (1) or down (-1) the same ladder that the user can do. Skips missing rungs. */
export function ladderNeighbour(e: Exercise, ctx: EngineContext, dir: 1 | -1): Exercise | null {
  const ladder = ctx.pool.byLadder.get(e.ladder) ?? [];
  const candidates = ladder.filter((x) => (dir === 1 ? x.ladderLevel > e.ladderLevel : x.ladderLevel < e.ladderLevel));
  if (candidates.length === 0) return null;
  return dir === 1 ? candidates[0]! : candidates[candidates.length - 1]!;
}

/**
 * Load for `to` that matches the effort of `loadKg` on `from`, using the
 * exercises' relative starting-load ratios. Rounded down to an owned dumbbell.
 */
export function convertLoad(from: Exercise, to: Exercise, loadKg: number | null, ctx: EngineContext): number | null {
  if (!isLoaded(to)) return null;
  const rf = STARTING_LOAD_RATIO[from.id]?.[ctx.profile.sex];
  const rt = STARTING_LOAD_RATIO[to.id]?.[ctx.profile.sex];
  if (loadKg !== null && isLoaded(from) && rf && rt) return roundDownToOwned((loadKg * rt) / rf, ctx.loadsFor(to));
  return startingLoadKg(to, ctx.profile, ctx.equipment, ctx.level, repRangeFor(to, ctx.level), TARGET_RIR);
}

const maxFor = maxRepsFor;

function sessionE1rm(sets: SetLog[]): number | null {
  let best: number | null = null;
  for (const s of sets) {
    if (s.loadKg === null || s.reps <= 0) continue;
    const v = e1RM(s.loadKg, s.reps, s.rir);
    if (best === null || v > best) best = v;
  }
  return best;
}

const maxOrNull = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.max(a, b);

function setsFor(progress: ExerciseProgress, logs: SetLog[]): SetLog[] {
  return logs.filter((l) => l.exerciseId === progress.exerciseId).sort((a, b) => a.setIndex - b.setIndex);
}

/** Progress for a different exercise after a ladder move or a swap. */
function moveTo(to: Exercise, loadKg: number | null, ctx: EngineContext, targetAt: "bottom" | "comfortable"): ExerciseProgress {
  const repRange = repRangeFor(to, ctx.level);
  return {
    exerciseId: to.id,
    loadKg: isLoaded(to) ? loadKg : null,
    repRange,
    targetRir: TARGET_RIR,
    targetReps: targetAt === "bottom" ? repRange[0] : defaultTargetReps(repRange, to.loadType),
    e1rmKg: null,
    bestE1rmKg: null,
    calibrated: false,
    timesPerformed: 0,
  };
}

function widen(e: Exercise, performed: ExerciseProgress, why: string): ProgressionResult {
  const [lo, hi] = performed.repRange;
  const step = e.loadType === "time" ? 15 : 3;
  const newHi = Math.min(maxFor(e), hi + step);
  if (newHi <= hi) {
    const next = { ...performed, targetReps: hi, maxedOut: true };
    if (performed.maxedOut) {
      return { next, performed: next, action: "hold", reason: "Same again: slow 3-second lowering, pause at the bottom." };
    }
    return {
      next,
      performed: next,
      action: "maxed_out",
      reason: `You've outgrown what your equipment allows on ${e.name}. Slow the lowering to 3 seconds and pause at the bottom, or consider heavier dumbbells.`,
    };
  }
  const next = { ...performed, repRange: [lo, newHi] as [number, number], targetReps: Math.min(newHi, hi + 1) };
  return { next, performed: next, action: "widen_range", reason: why };
}

/** Ranges saved before a cap existed (e.g. 30 reps per side) are brought back inside it. */
function withinCap(p: ExerciseProgress, e: Exercise): ExerciseProgress {
  const cap = maxFor(e);
  if (p.repRange[1] <= cap) return p;
  const repRange: [number, number] = [Math.min(p.repRange[0], cap), cap];
  return { ...p, repRange, targetReps: Math.min(p.targetReps, cap) };
}

/** How a set felt: what was said, else read from the reps left. Null when it was logged without saying. */
export function feelOf(s: Pick<SetLog, "feel" | "rir">): Feel | null {
  if (s.feel !== undefined) return s.feel;
  return s.rir >= 4 ? "easy" : s.rir >= 1 ? "right" : "hard";
}

/** What a session of one exercise counts as. */
export interface Judgement {
  /** Every prescribed set done at one weight, in the range, felt easy or right, no pain. */
  clean: boolean;
  /** Form broke down, or nothing was left in reserve, which is how lost form is logged. */
  formBroke: boolean;
}

/** The bottom of the rep range today: lower while a break's cut was taken in reps rather than weight. */
export const lowestReps = (p: Pick<ExerciseProgress, "repRange" | "returning">): number => Math.max(1, p.repRange[0] - (p.returning?.repsOff ?? 0));

/** Whether an exercise's session was a good one, against the sets it was prescribed. */
export function judge(p: Pick<ExerciseProgress, "repRange" | "returning">, sets: SetLog[], prescribed = sets.length): Judgement {
  const lo = lowestReps(p);
  const feels = sets.map(feelOf);
  return {
    clean: sets.length > 0 && sets.length >= prescribed && sets.every((s) => !s.painFlag && s.reps >= lo) && feels.every((f) => f === "easy" || f === "right"),
    formBroke: feels.includes("form") || feels.includes("hard"),
  };
}

const sameDay = (a: number, b: number): boolean => new Date(a).toDateString() === new Date(b).toDateString();

/** The record with this session counted towards entry versions, benchmarks and coming back. */
export function withExposure(p: ExerciseProgress, j: Judgement, at: number | undefined, recovered = true): ExerciseProgress {
  if (!j.clean) return { ...p, cleanStreak: 0, ...(j.formBroke ? { formBroke: true } : {}) };
  const { formBroke: _, returning, ...rest } = p;
  // One session a day counts.
  if (at !== undefined && p.lastCleanAt !== undefined && sameDay(at, p.lastCleanAt)) return returning ? { ...rest, returning } : rest;
  const cleanStreak = (p.cleanStreak ?? 0) + 1;
  const left = (returning?.left ?? 0) - (recovered ? 1 : 0);
  return {
    ...rest,
    cleanStreak,
    cleanCount: (p.cleanCount ?? 0) + 1,
    ...(at !== undefined ? { firstCleanAt: p.firstCleanAt ?? at, lastCleanAt: at } : {}),
    ...(cleanStreak >= UNLOCK_SESSIONS ? { unlocked: true } : {}),
    ...(returning && left > 0 ? { returning: { ...returning, left } } : {}),
  };
}

const DAY_MS = 86_400_000;

/**
 * Whether an exercise is ready for its first benchmark set (as many good reps as you can): enough good
 * sessions over enough days for the person's age, and nothing unresolved.
 */
export function benchmarkReady(e: Exercise, p: ExerciseProgress | undefined, profile: Pick<Profile, "age">, now: number | undefined): boolean {
  return p !== undefined && !p.calibrated && benchmarkAllowed(e, p, profile, now);
}

/**
 * Whether a benchmark set would be all right on an exercise, its first or a re-test. Never under 18, while
 * coming back from a break, or on holds, helped or lowering-only versions and first rungs.
 */
export function benchmarkAllowed(e: Exercise, p: ExerciseProgress | undefined, profile: Pick<Profile, "age">, now: number | undefined): boolean {
  const gate = benchmarkGate(profile.age);
  if (!gate || !p || p.returning || p.painCheck || p.formBroke) return false;
  if (e.loadType === "time" || e.assisted || e.ladderLevel === 0 || e.ladder === "vpull_negative") return false;
  return (p.cleanCount ?? 0) >= gate.sessions && now !== undefined && p.firstCleanAt !== undefined && now - p.firstCleanAt >= gate.days * DAY_MS;
}

/** The next easier thing to do when there's no lighter weight: a rung down, else a lighter exercise of the same kind. */
export function easierVersion(e: Exercise, ctx: EngineContext): Exercise | null {
  return ladderNeighbour(e, ctx, -1) ?? (isLoaded(e) || e.loadType === "band" ? (lighterOptions(e, ctx, true).find((x) => !x.assisted) ?? null) : null);
}

/** Moving down to an easier version: a rung on the same ladder, or a stand-in that leads back here. */
export function stepDown(e: Exercise, to: Exercise, loadKg: number | null, ctx: EngineContext): ExerciseProgress {
  const next = moveTo(to, convertLoad(e, to, loadKg, ctx), ctx, "comfortable");
  return to.ladder === e.ladder ? next : { ...next, standsFor: e.id };
}

/** How much harder `to` is, as a share; Infinity when there's nothing to compare. */
function stepSize(from: Exercise, to: Exercise): number {
  if (isLoaded(from) && isLoaded(to)) return 0;
  if (from.bodyweightFraction && to.bodyweightFraction && !isLoaded(to)) return to.bodyweightFraction / from.bodyweightFraction - 1;
  return Infinity;
}

/** A step up this much harder needs more proof first. */
const isBigStep = (step: number): boolean => step > MAX_OVER - 1 + 1e-6;

/** Sessions in a row at the top of the range before a step up: fewer when they felt easy, more for a big step. */
export function sessionsNeeded(step: number): { easy: number; right: number } {
  return isBigStep(step) ? { easy: 2, right: 3 } : { easy: 1, right: 2 };
}

/** Seconds a hold grows by, where a rep would be added. */
const HOLD_STEP = 5;

/**
 * Between-session progression for one exercise (double progression with dumbbell-aware steps), in the
 * plan's order: pain, lost form, too hard or short of the range, then steps up. Loads follow what the
 * user actually lifted: the last set's load is the working load, so mid-session changes carry forward.
 * `prescribed` is how many sets were planned; a session short of that never moves anything up.
 */
export function progressExercise(saved: ExerciseProgress, logs: SetLog[], ctx: EngineContext, prescribed?: number): ProgressionResult {
  const e = getExercise(saved.exerciseId);
  const progress = withinCap(saved, e);
  const all = setsFor(progress, logs);
  if (all.length === 0) return { next: progress, performed: progress, action: "hold", reason: "No sets logged." };

  const units = ctx.loadUnits;
  const workingLoad = isLoaded(e) ? (all[all.length - 1]!.loadKg ?? progress.loadKg) : null;
  const atWorking = isLoaded(e) ? all.filter((s) => s.loadKg === workingLoad) : all;
  // Imported or hand-edited logs may have no set at the working load; judge them all then.
  const sets = atWorking.length > 0 ? atWorking : all;
  // After a mid-session weight change the old rep target belonged to the old weight.
  const loadChanged = isLoaded(e) && workingLoad !== null && progress.loadKg !== null && Math.abs(workingLoad - progress.loadKg) > 1e-6;
  const hi = progress.repRange[1];
  const lo = lowestReps(progress);
  const minReps = Math.min(...sets.map((s) => s.reps));
  const feels = sets.map(feelOf);
  const e1 = sessionE1rm(sets);

  const performed: ExerciseProgress = {
    ...progress,
    easyStreak: 0,
    rightStreak: 0,
    painCheck: false,
    loadKg: workingLoad,
    e1rmKg: e1 ?? progress.e1rmKg,
    bestE1rmKg: maxOrNull(progress.bestE1rmKg, e1),
    timesPerformed: progress.timesPerformed + 1,
  };
  const same = (patch: Partial<ExerciseProgress>, action: ProgressionAction, reason: string): ProgressionResult => {
    const next = { ...performed, ...patch };
    return { next, performed: next, action, reason };
  };
  const move = (next: ExerciseProgress, action: ProgressionAction, reason: string): ProgressionResult => ({ next, performed, action, reason });
  const streaks = { easyStreak: progress.easyStreak ?? 0, rightStreak: progress.rightStreak ?? 0 };

  if (all.some((s) => s.painFlag)) {
    // Pain stops progression, not the exercise: a replacement for the same muscles isn't automatically
    // pain-free. It stays put (a step lighter where there is one) and you're asked how it feels first.
    const lighter = workingLoad !== null ? prevOwnedLoad(workingLoad, ctx.loadsFor(e)) ?? workingLoad : null;
    return same({ loadKg: lighter, targetReps: progress.repRange[0], painCheck: true }, "pain",
      `You flagged pain on ${e.name}. Nothing gets heavier for now${lighter !== null && lighter !== workingLoad ? ", it's a step lighter," : ""} and you'll be asked how it feels before you start it next time. If the pain was sharp or keeps coming back, get it checked.`);
  }

  const form = feels.includes("form");
  if (form || feels.includes("hard") || minReps < lo) {
    const why = form ? "Your form broke down" : feels.includes("hard") ? "That left nothing in reserve" : "That came in under the rep range";
    if (isLoaded(e) && workingLoad !== null) {
      const prev = prevOwnedLoad(workingLoad, ctx.loadsFor(e));
      if (prev !== null) {
        const target = e1 !== null ? clamp(repsAtLoad(e1, prev) - progress.targetRir, lo, hi) : clamp(lo + 2, lo, hi);
        return same({ loadKg: prev, targetReps: target }, "load_down", `${why}: down to ${formatLoad(prev, e.loadType, units)} to build back up.`);
      }
    }
    const down = easierVersion(e, ctx);
    if (down) return move(stepDown(e, down, workingLoad, ctx), "ladder_down", `${why}: switching to ${down.name} to build back up.`);
    return same({ targetReps: lo }, "hold", `${why}, but there's nothing easier here: same setup, aim for the bottom of the range.`);
  }

  // No word on how it felt: nothing moves, and nothing already earned is lost.
  if (feels.includes(null)) {
    return same(streaks, "hold", e.loadType === "time"
      ? "Same target next time. Tell us how many seconds you had left after each hold."
      : "Same again next time. Say how many reps you had left and RepCurve can tell when to move you up.");
  }
  if (progress.returning) {
    return same({}, "hold", "Good to have you back. The weight holds while you do a few sessions with fewer sets.");
  }
  if (all.length < (prescribed ?? 0) || sets.length < all.length) {
    const target = loadChanged ? clamp(minReps, lo, hi) : progress.targetReps;
    return same({ targetReps: target }, "hold", sets.length < all.length ? "The weight changed partway, so it stays where you finished." : "Not every set was done, so it stays where it is.");
  }

  const allTop = sets.every((s) => s.reps >= hi);
  if (allTop && progress.painCheck) {
    return same({ painCheck: false }, "hold", "Pain-free this time. Same again next time before anything gets harder.");
  }

  if (allTop) {
    const easy = feels.every((f) => f === "easy");
    const easyStreak = easy ? streaks.easyStreak + 1 : 0;
    const rightStreak = streaks.rightStreak + 1;
    const heavier = isLoaded(e) && workingLoad !== null ? nextOwnedLoad(workingLoad, ctx.loadsFor(e)) : null;
    const back = progress.standsFor !== undefined ? (ctx.pool.exercises.find((x) => x.id === progress.standsFor) ?? null) : null;
    const up = heavier === null && !e.assisted ? (back ?? ladderNeighbour(e, ctx, 1)) : null;
    const step = heavier !== null ? heavier / workingLoad! - 1 : up ? stepSize(e, up) : 0;
    const peak = repsBeforeBigStep(e, hi);
    if (isBigStep(step) && Number.isFinite(step) && hi < peak) {
      return same({ repRange: [progress.repRange[0], peak], targetReps: hi + 1 }, "widen_range",
        `Top of the range, but the next step is a big one: build up to ${peak} reps first.`);
    }
    const need = sessionsNeeded(step);
    if (easyStreak < need.easy && rightStreak < need.right) {
      const more = need.right - rightStreak;
      const then = e.assisted ? "you'll use a little less help" : heavier !== null ? "the weight goes up" : up ? "you'll move on" : "you'll build more reps";
      const times = more === 1 ? "once more" : `${more} more times`;
      return same({ easyStreak, rightStreak, targetReps: hi }, "hold",
        `Top of the range. Do that ${times} and ${then}${need.right > 2 ? ": the next step is a big one" : ""}.`);
    }
    if (e.assisted) {
      return same({ targetReps: lo }, "load_up",
        "Top of the range: use a little less help next time (a lighter band, or less assistance on the machine) and build back up from the bottom of the range.");
    }
    if (heavier !== null) {
      // Reps built up for a big step go back to the usual range at the new weight.
      return same({ loadKg: heavier, repRange: [lo, Math.min(hi, repRangeFor(e, ctx.level)[1])], targetReps: lo }, "load_up", `Top of the range: up to ${formatLoad(heavier, e.loadType, units)}, starting at ${lo} reps.`);
    }
    if (up) {
      const why = isLoaded(e) ? "you've maxed out your weights here" : "you own this rep range";
      return move(moveTo(up, convertLoad(e, up, workingLoad, ctx), ctx, "bottom"), "ladder_up", `Top of the range and ${why}: moving up to ${up.name}.`);
    }
    return widen(e, performed, isLoaded(e)
      ? "Heaviest weight and the hardest version you can do here: building more reps."
      : e.loadType === "time" ? "Holding longer next time." : "Hardest version available here: building more reps.");
  }

  const more = e.loadType === "time" ? HOLD_STEP : 1;
  const target = clamp(Math.max(loadChanged ? 0 : progress.targetReps, minReps + more), lo, hi);
  return same({ targetReps: target }, "add_rep",
    e.loadType === "time" ? "Same hold next time; add a few seconds if you can." : "Same weight next time; aim for one more rep.");
}

/**
 * Set the working weight (or rung) from a benchmark set: the first set of a session, done for as many
 * good reps as possible stopping about two short of failure (see benchmarkReady for when).
 */
export function calibrate(progress: ExerciseProgress, logs: SetLog[], ctx: EngineContext): ProgressionResult {
  const all = setsFor(progress, logs);
  const first = all[0];
  if (!first) return { next: progress, performed: progress, action: "hold", reason: "No sets logged." };
  // Pain, lost form, or no word on how it felt: nothing to set a weight from.
  if (all.some((s) => s.painFlag || feelOf(s) === "form") || feelOf(first) === null) return progressExercise(progress, logs, ctx);

  const e = getExercise(progress.exerciseId);
  const units = ctx.loadUnits;
  const [lo, hi] = progress.repRange;
  const rirT = progress.targetRir;
  const e1 = sessionE1rm(all);
  const base: ExerciseProgress = {
    ...progress,
    e1rmKg: e1 ?? progress.e1rmKg,
    bestE1rmKg: maxOrNull(progress.bestE1rmKg, e1),
    calibrated: true,
    timesPerformed: progress.timesPerformed + 1,
  };
  delete base.easyStreak;
  delete base.rightStreak;
  const same = (patch: Partial<ExerciseProgress>, reason: string): ProgressionResult => {
    const next = { ...base, ...patch };
    return { next, performed: next, action: "calibrated", reason };
  };
  const move = (to: Exercise, loadKg: number | null, reason: string): ProgressionResult => ({
    next: moveTo(to, loadKg, ctx, "comfortable"),
    performed: base,
    action: "calibrated",
    reason,
  });

  if (isLoaded(e) && e1 !== null) {
    const owned = ctx.loadsFor(e);
    let chosen: number | null = null;
    for (const w of owned) if (repsAtLoad(e1, w) - rirT >= lo) chosen = w;
    if (chosen === null) {
      const down = ladderNeighbour(e, ctx, -1);
      if (down) return move(down, convertLoad(e, down, owned[0] ?? null, ctx), `Benchmark: ${e.name} is heavy for now, so you'll start with ${down.name}.`);
      const lightest = owned[0] ?? first.loadKg;
      return same({ loadKg: lightest, targetReps: lo }, `Benchmark: working weight ${formatLoad(lightest, e.loadType, units)}, aim for ${lo} reps.`);
    }
    const capacity = repsAtLoad(e1, chosen) - rirT;
    if (capacity > hi && chosen === owned[owned.length - 1]) {
      const up = ladderNeighbour(e, ctx, 1);
      if (up) return move(up, convertLoad(e, up, chosen, ctx), `Benchmark: your heaviest dumbbell is light for ${e.name}, so you'll move up to ${up.name}.`);
      const newHi = Math.max(hi, Math.min(maxFor(e), capacity));
      return same({ loadKg: chosen, repRange: [lo, newHi], targetReps: newHi },
        `Benchmark: your heaviest dumbbell is light here, so sets run longer (up to ${newHi} reps).`);
    }
    const target = clamp(capacity, lo, hi);
    return same({ loadKg: chosen, targetReps: target },
      `Benchmark: working weight ${formatLoad(chosen, e.loadType, units)}, aim for ${target} reps.`);
  }

  // Bodyweight and band exercises: the benchmark sets the rung and the rep target.
  const capacity = first.reps + first.rir - rirT;
  if (capacity > hi) {
    const up = ladderNeighbour(e, ctx, 1);
    if (up) return move(up, convertLoad(e, up, null, ctx), `Benchmark: ${e.name} is easy for you, so you'll start on ${up.name}.`);
    const newHi = Math.max(hi, Math.min(maxFor(e), capacity));
    return same({ repRange: [lo, newHi], targetReps: newHi }, `Benchmark: aim for ${newHi} reps.`);
  }
  if (capacity < lo) {
    const down = ladderNeighbour(e, ctx, -1);
    if (down) return move(down, convertLoad(e, down, null, ctx), `Benchmark: ${e.name} is hard for now, so you'll build up with ${down.name}.`);
    return same({ targetReps: lo }, `Benchmark: aim for ${lo} reps, fewer is fine while you build up.`);
  }
  return same({ targetReps: capacity }, `Benchmark: aim for ${capacity} reps.`);
}
