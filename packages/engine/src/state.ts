import { getExercise } from "@repcurve/exercises";
import { formatLoad, prevOwnedLoad, roundDownToOwned } from "@repcurve/shared";
import type { Exercise, SetLog, TrainingLevel } from "@repcurve/shared";
import { COMEBACK_DAYS, firstTimeSetCap, returnPlan, returnSets, type ReturnPlan } from "./care.js";
import type { EngineContext } from "./context.js";
import { areaName, cautionAreasFor, markCaution, type TrainingProfile } from "./profile.js";
import { startWith, type Start } from "./entry.js";
import { coldTargetKg, isLoaded, repRangeFor, startingPoint } from "./loads.js";
import {
  benchmarkReady,
  calibrate,
  easierVersion,
  freshProgress,
  judge,
  ladderNeighbour,
  stepDown,
  withExposure,
  progressExercise,
  type ExerciseProgress,
  type ProgressionAction,
  type ProgressionResult,
} from "./progression.js";
import { TARGET_RIR, buildPrescription, clamp, maxRepsFor } from "./prescribe.js";
import { rampSeconds } from "./session.js";
import { finisherSeconds, setupSeconds, supersetSeconds } from "./timing.js";
import type { Prescription, SessionPlan, Superset } from "./types.js";

/** Everything that carries over from one session to the next. Plain JSON, safe to persist. */
export interface TrainingState {
  version: 1;
  /**
   * Programmed exercise → exercise the user does instead, after ladder moves,
   * pain swaps or a "always use this instead" choice. Never chained.
   */
  substitutions: Record<string, string>;
  exercises: Record<string, ExerciseProgress>;
  /** Strength sessions left in the current deload. */
  deloadRemaining: number;
  /** Why the current deload started: recent sessions were grinds, or it was due. Absent outside a deload. */
  deloadReason?: DeloadReason;
  /** Strength sessions since the last deload or break. Absent in states saved before scheduled deloads (read as 0). */
  sessionsSinceDeload?: number;
  /** Share of "grinder" sets (0 left in the tank, or below the rep range) in recent strength sessions. */
  strain: number[];
  strengthSessionsLogged: number;
  /** Interval sessions done well, for people building up slowly (see gentleEffort). Absent means none. */
  intervalSessions?: number;
}

export function initialTrainingState(): TrainingState {
  return { version: 1, substitutions: {}, exercises: {}, deloadRemaining: 0, strain: [], strengthSessionsLogged: 0 };
}

export type DeloadReason = "strain" | "scheduled";

/**
 * Weeks of training after which a planned lighter week is due, for lifters past the novice stage.
 * Novices recover quickly and only deload when sessions turn into grinds. For trained lifters a
 * light week every 4 to 8 weeks is common practice; the advanced interval matches the length of
 * an exercise block. [verify]
 */
export const SCHEDULED_DELOAD_WEEKS: Record<TrainingLevel, number | null> = { novice: null, intermediate: 8, advanced: 6 };

export function resolveExercise(state: TrainingState, programmedId: string): string {
  return state.substitutions[programmedId] ?? programmedId;
}

function cloneState(s: TrainingState): TrainingState {
  return JSON.parse(JSON.stringify(s)) as TrainingState;
}

/**
 * Every programmed exercise currently resolving to `fromId` resolves to `toId` from now on.
 * The target is resolved first, so substitutions never chain.
 */
function redirect(state: TrainingState, fromId: string, toId: string): void {
  const resolved = resolveExercise(state, toId);
  const target = resolved === fromId ? toId : resolved;
  const programmed = new Set<string>([fromId, ...Object.keys(state.substitutions)]);
  const moving = [...programmed].filter((x) => resolveExercise(state, x) === fromId);
  for (const x of moving) {
    if (x === target) delete state.substitutions[x];
    else state.substitutions[x] = target;
  }
}

/** "Always do this instead": a permanent swap from the current exercise to another. */
export function preferExercise(state: TrainingState, currentId: string, newId: string): TrainingState {
  const next = cloneState(state);
  redirect(next, currentId, newId);
  return next;
}

export function prescriptionsOf(session: SessionPlan): Prescription[] {
  return [...session.supersets.flatMap((ss) => ss.items), ...(session.finisher ? [session.finisher] : [])];
}

function ownedOrRounded(loadKg: number, owned: number[]): number {
  if (owned.some((w) => Math.abs(w - loadKg) < 1e-6)) return loadKg;
  return roundDownToOwned(loadKg, owned) ?? loadKg;
}

/** A prescription for `exercise` in `slot`, using what the state remembers about it. */
export function prescriptionFor(
  exercise: Exercise,
  slot: string,
  sets: number,
  state: TrainingState,
  ctx: EngineContext,
  fallback?: Prescription,
  /** Sets as in a settled week: no first-time or coming-back reductions. */
  settled = false,
): Prescription {
  const progress = state.exercises[exercise.id];
  const stored = progress?.repRange ?? fallback?.repRange ?? repRangeFor(exercise, ctx.level);
  // Ranges saved before a cap existed (e.g. 30 reps per side) are brought back inside it.
  const cap = maxRepsFor(exercise);
  const repRange: [number, number] = [Math.min(stored[0], cap), Math.min(stored[1], cap)];
  const owned = ctx.loadsFor(exercise);
  const start = startingPoint(exercise, ctx.profile, ctx.equipment, ctx.level, repRange);
  const remembered = progress ? progress.loadKg : (fallback?.loadKg ?? null);
  const loadKg = !isLoaded(exercise) || owned.length === 0 ? null : remembered !== null ? ownedOrRounded(remembered, owned) : start.loadKg;
  // Coming back after a break: fewer sets, and fewer reps where the weight couldn't come down.
  const back = settled ? undefined : progress?.returning;
  const repsOff = back?.repsOff ?? 0;
  const targetReps = Math.max(1, clamp(progress?.targetReps ?? fallback?.targetReps ?? start.targetReps, repRange[0], repRange[1]) - repsOff);
  if (repsOff > 0) repRange[0] = Math.max(1, repRange[0] - repsOff);
  if (back) sets = returnSets(sets, back.share);
  if (!settled) sets = Math.min(sets, firstTimeSetCap(ctx.profile, progress?.timesPerformed ?? 0));
  const p = buildPrescription({
    exercise,
    slot,
    sets,
    repRange,
    targetReps,
    loadKg,
    targetRir: progress?.targetRir ?? TARGET_RIR,
    benchmarkSet: false,
    units: ctx.loadUnits,
  });
  if (progress?.painCheck) p.painCheck = true;
  if (!progress && loadKg !== null) p.coldStart = true;
  return p;
}

/** A step lighter, for a deload. */
function lighter(p: Prescription, ctx: EngineContext): Prescription {
  const e = getExercise(p.exerciseId);
  const prev = p.loadKg === null ? null : prevOwnedLoad(p.loadKg, ctx.loadsFor(e));
  return prev === null ? p : { ...p, loadKg: prev, loadDisplay: formatLoad(prev, p.loadType, ctx.loadUnits) };
}

/** Reps taken off when a small cut rounds back to the same weight (rule 27). */
const RETURN_REPS_OFF = 3;
/** The largest cut that can be taken in reps; anything bigger needs a lighter weight or an easier version (rules 27 and 28). */
const SMALL_CUT = 0.15;

/** The owned weight nearest to `target`, the lighter of two as near, and never above `ceiling`. */
function nearestOwned(target: number, ceiling: number, owned: number[]): number | null {
  let best: number | null = null;
  for (const w of owned) {
    if (w > ceiling + 1e-9) break;
    if (best === null || Math.abs(w - target) < Math.abs(best - target) - 1e-9) best = w;
  }
  return best;
}

/** One exercise after a break, or the easier version it becomes (when that can't be avoided). */
function afterBreak(p: ExerciseProgress, plan: ReturnPlan, ctx: EngineContext): ExerciseProgress {
  const e = getExercise(p.exerciseId);
  const { easyStreak: _e, rightStreak: _r, returning: _b, ...rest } = p;
  const returning = { left: plan.sessions, share: plan.share };
  const base: ExerciseProgress = { ...rest, returning };
  if (plan.cut === 0) return base;
  const fewerReps = { ...base, returning: { ...returning, repsOff: RETURN_REPS_OFF } };
  const easier = (): ExerciseProgress | null => {
    const down = easierVersion(e, ctx);
    return down ? { ...stepDown(e, down, p.loadKg, ctx), returning } : null;
  };
  if (e.loadType === "time") return { ...base, targetReps: Math.max(5, Math.round((p.targetReps * (1 - plan.cut)) / 5) * 5) };

  const owned = ctx.loadsFor(e);
  if (plan.reestimate) {
    // Worked out afresh, and never above the cut weight (rules 23 and 29). A new benchmark can follow.
    const { firstCleanAt: _f, lastCleanAt: _l, ...known } = base;
    const fresh = { ...known, calibrated: false, cleanCount: 0, cleanStreak: 0, e1rmKg: null, repRange: repRangeFor(e, ctx.level) };
    if (p.loadKg === null || owned.length === 0) return easier() ?? { ...fresh, targetReps: fresh.repRange[0] };
    const ceiling = p.loadKg * (1 - plan.cut);
    const start = startingPoint(e, ctx.profile, ctx.equipment, ctx.level, fresh.repRange);
    const fit = owned.filter((w) => w <= Math.min(ceiling, coldTargetKg(e, ctx.profile, ctx.level)) + 1e-9).at(-1);
    if (fit !== undefined) return { ...fresh, loadKg: fit, targetReps: start.targetReps };
    if (!start.tooHeavy && owned[0]! <= ceiling + 1e-9) return { ...fresh, loadKg: owned[0]!, targetReps: fresh.repRange[0] };
    return easier() ?? { ...fresh, loadKg: Math.min(p.loadKg, owned[0]!), targetReps: fresh.repRange[0] };
  }
  const small = plan.cut <= SMALL_CUT + 1e-9;
  if (p.loadKg === null || owned.length === 0) return small ? fewerReps : (easier() ?? fewerReps);
  const near = nearestOwned(p.loadKg * (1 - plan.cut), p.loadKg, owned);
  if (near !== null && near < p.loadKg - 1e-9) return { ...base, loadKg: near };
  if (small) return fewerReps;
  const prev = prevOwnedLoad(p.loadKg, owned);
  return prev !== null ? { ...base, loadKg: prev } : (easier() ?? fewerReps);
}

/**
 * The training state on the first session back after a break of this many days: every weight comes
 * down once, and each exercise does fewer sets until it has had a few good sessions. Any deload under
 * way is over, since the break was rest enough. Unchanged for a break under two weeks.
 */
export function beginReturn(state: TrainingState, daysAway: number, ctx: EngineContext, medical = false): TrainingState {
  const plan = returnPlan(daysAway, ctx.profile.age, medical);
  if (!plan) return state;
  const next = cloneState(state);
  for (const p of Object.values(state.exercises)) {
    const after = afterBreak(p, plan, ctx);
    const known = next.exercises[after.exerciseId];
    if (after.exerciseId === p.exerciseId) next.exercises[p.exerciseId] = { ...after, ...(known?.standsFor ? { standsFor: known.standsFor } : {}) };
    else {
      // Coming back up to it later starts from its lightest weight, not the one from before the break.
      const lightest = ctx.loadsFor(getExercise(p.exerciseId))[0];
      if (known && known.loadKg !== null && lightest !== undefined) known.loadKg = Math.min(known.loadKg, lightest);
      const easier = next.exercises[after.exerciseId];
      // The easier version takes its place; one already done keeps its own record, which is cut on its own turn.
      if (!easier) next.exercises[after.exerciseId] = after;
      else if (after.standsFor) next.exercises[after.exerciseId] = { ...easier, standsFor: after.standsFor };
      redirect(next, p.exerciseId, after.exerciseId);
    }
  }
  next.deloadRemaining = 0;
  delete next.deloadReason;
  next.strain = [];
  return next;
}

/**
 * Shrink a strength session until it fits its time budget: drop rounds from
 * the last superset first (not below two), then the finisher, then whole
 * supersets. Needed when swaps or ladder moves bring in slower exercises.
 */
/** Sessions may run this far over budget before anything is cut. */
export const BUDGET_TOLERANCE = 0.05;
/** A whole pattern pair is only dropped to save at least this much. */
const MIN_PAIR_SAVING_SEC = 60;

/**
 * Re-time a personalised session and fit it to its budget. Sets are timed from the
 * reps the user will actually do. When over budget (beyond a small tolerance) the
 * smallest cut that helps goes first: one round of a superset above two rounds,
 * then a finisher set, then rounds down to one, and a whole pair only when that
 * saves at least a minute. Anything cut that fits again afterwards is put back.
 */
export function fitToBudget(session: SessionPlan): SessionPlan {
  if (session.kind !== "strength") return session;
  // What was planned, per superset and per exercise: cuts can be put back, never more than this
  // (the plan already kept each muscle's week within its ceiling).
  const plannedSets = session.supersets.map((ss) => ss.items.map((p) => p.sets));
  let supersets: Superset[] = session.supersets.map((ss) => ({ ...ss, items: ss.items.map((p) => ({ ...p })) }));
  const plannedFinisher = session.finisher;
  let finisher = plannedFinisher ? { ...plannedFinisher } : null;

  const timedItem = (p: Prescription, sets = p.sets) => ({ exercise: getExercise(p.exerciseId), repRange: p.repRange, reps: p.targetReps, sets });
  /** Sets each exercise would do with the superset at `rounds` (an exercise one set behind stays one behind). */
  const setsAt = (ss: Superset, rounds: number, i: number) =>
    ss.items.map((p, j) => Math.min(plannedSets[i]?.[j] ?? rounds, Math.max(1, rounds - (ss.rounds - p.sets))));
  // Setup (machines, bars, band anchors) and warm-up sets happen once; each round costs the same after that.
  const secsAt = (ss: Superset, rounds: number) => {
    const i = supersets.indexOf(ss);
    const sets = setsAt(ss, rounds, i);
    const exercises = ss.items.map((p) => getExercise(p.exerciseId));
    return (
      supersetSeconds(ss.items.map((p, j) => timedItem(p, sets[j])), Math.max(...sets), ss.transitionSec, ss.restSec) +
      setupSeconds(exercises) +
      rampSeconds(exercises, i)
    );
  };
  const secsFor = (ss: Superset) => secsAt(ss, ss.rounds);
  const roundSecs = (ss: Superset) => secsFor(ss) - secsAt(ss, ss.rounds - 1);
  const finisherSecs = (f: Prescription | null) => (f ? finisherSeconds(getExercise(f.exerciseId), f.repRange, f.sets, f.targetReps) : 0);
  const totalSec = () => session.warmupMinutes * 60 + supersets.reduce((s, ss) => s + secsFor(ss), 0) + finisherSecs(finisher);
  const budgetSec = session.budgetMinutes * 60;
  const limitSec = budgetSec * (1 + BUDGET_TOLERANCE);
  const setRounds = (ss: Superset, rounds: number) => {
    const sets = setsAt(ss, rounds, supersets.indexOf(ss));
    ss.items.forEach((p, j) => (p.sets = sets[j]!));
    ss.rounds = Math.max(...sets);
  };
  /** Of the supersets that can lose a round, the cheapest round that clears the overage, else the most expensive. */
  const roundToCut = (minRounds: number): Superset | undefined => {
    const over = totalSec() - limitSec;
    const options = supersets.filter((ss) => ss.rounds > minRounds).sort((a, b) => roundSecs(a) - roundSecs(b));
    return options.find((ss) => roundSecs(ss) >= over) ?? options[options.length - 1];
  };

  while (totalSec() > limitSec + 1e-9) {
    const over = totalSec() - budgetSec;
    const aboveTwo = roundToCut(2);
    if (aboveTwo) setRounds(aboveTwo, aboveTwo.rounds - 1);
    else if (finisher && finisher.sets > 1) finisher = { ...finisher, sets: finisher.sets - 1 };
    else if (finisher) finisher = null;
    else if (roundToCut(1)) {
      const ss = roundToCut(1)!;
      setRounds(ss, ss.rounds - 1);
    } else if (supersets.length > 1 && over >= MIN_PAIR_SAVING_SEC) supersets = supersets.slice(0, -1);
    else break;
  }

  // Put back what was cut and fits within the budget itself: rounds first (cheapest first, up to
  // each superset's planned rounds), then the finisher.
  let restored = true;
  while (restored) {
    restored = false;
    const candidates = supersets
      .filter((ss, i) => ss.items.some((p, j) => p.sets < (plannedSets[i]?.[j] ?? 0)))
      .sort((a, b) => secsAt(a, a.rounds + 1) - secsFor(a) - (secsAt(b, b.rounds + 1) - secsFor(b)));
    for (const ss of candidates) {
      const i = supersets.indexOf(ss);
      const target = ss.items.map((p, j) => Math.min(p.sets + 1, plannedSets[i]![j]!));
      const before = secsFor(ss);
      const prev = ss.items.map((p) => p.sets);
      ss.items.forEach((p, j) => (p.sets = target[j]!));
      ss.rounds = Math.max(...target);
      if (totalSec() <= budgetSec + 1e-9 && secsFor(ss) > before) {
        restored = true;
        break;
      }
      ss.items.forEach((p, j) => (p.sets = prev[j]!));
      ss.rounds = Math.max(...prev);
    }
    if (restored || !plannedFinisher) continue;
    const next = finisher ? (finisher.sets < plannedFinisher.sets ? { ...finisher, sets: finisher.sets + 1 } : null) : { ...plannedFinisher, sets: 1 };
    if (next && totalSec() - finisherSecs(finisher) + finisherSecs(next) <= budgetSec) {
      finisher = next;
      restored = true;
    }
  }

  for (const ss of supersets) ss.estimatedSec = secsFor(ss);
  const estimatedMinutes = Math.round((totalSec() / 60) * 10) / 10;
  // A note written before first-time or coming-back sets were cut gives the length as it is now.
  const notes = session.notes?.map((n) => n.replace(/^About \d+ of your/, `About ${Math.round(estimatedMinutes)} of your`));
  return { ...session, supersets, finisher, estimatedMinutes, ...(notes ? { notes } : {}) };
}

export interface ApplyOptions {
  /** Days since the last logged strength session; a break of two weeks or more eases you back in. */
  daysSinceLastStrength?: number;
  /** The break was for illness, injury or surgery: coming back is gentler (see returnPlan). */
  medicalBreak?: boolean;
  /** Epoch ms now, for benchmark sets that wait a number of days. Without it there are none. */
  now?: number;
  /** Describe a settled week: no first-time or coming-back set reductions. */
  settled?: boolean;
}

/**
 * Personalise a planned session with what the training state remembers: substituted exercises, easier
 * first versions, working weights, rep targets, benchmark sets, deloads and comebacks.
 */
export function applyState(session: SessionPlan, saved: TrainingState, ctx: EngineContext, opts: ApplyOptions = {}): SessionPlan {
  if (session.kind !== "strength") return session;
  const away = saved.strengthSessionsLogged > 0 ? (opts.daysSinceLastStrength ?? 0) : 0;
  const back = opts.settled ? null : returnPlan(away, ctx.profile.age, opts.medicalBreak);
  const state = back ? beginReturn(saved, away, ctx, opts.medicalBreak) : saved;
  const inPool = new Set(ctx.pool.exercises.map((e) => e.id));
  const used = new Set<string>();
  const usable = (id: string) => inPool.has(id) && !used.has(id);

  /**
   * The exercise for a slot: its substitute, else what was programmed, else another exercise of the
   * same movement; or, for one never done before, the version to start on (see startWith). In an
   * alternate block, a swap or ladder move made on the slot's usual exercise carries over (unless the
   * alternate has its own), so a block of variety never undoes a "do this instead" or drops someone
   * back down a ladder they have climbed.
   */
  const pick = (p: Prescription): Start | null => {
    const carried = p.alternateOf !== undefined && state.substitutions[p.exerciseId] === undefined && state.substitutions[p.alternateOf] !== undefined;
    const resolved = carried ? resolveExercise(state, p.alternateOf!) : resolveExercise(state, p.exerciseId);
    const startOn = (id: string) => (usable(id) ? startWith(getExercise(id), state.exercises, ctx, usable) : null);
    const first = startOn(resolved) ?? startOn(p.exerciseId);
    if (first) return first;
    const planned = getExercise(p.exerciseId);
    const alternatives = ctx.pool.exercises
      // An arm or shoulder exercise that can't be started yet gives way to one for the same muscles, or to nothing.
      .filter((e) => e.pattern === planned.pattern && !used.has(e.id) && (planned.pattern !== "isolation" || !inPool.has(planned.id) || e.family === planned.family))
      .sort((a, b) => Number(!!state.exercises[b.id]) - Number(!!state.exercises[a.id]) || TIER_RANK[a.tier] - TIER_RANK[b.tier] || a.ladderLevel - b.ladderLevel);
    for (const e of alternatives) {
      const start = startOn(e.id);
      if (start) return start;
    }
    return null;
  };

  const remap = (p: Prescription, deloading: boolean): Prescription | null => {
    const start = pick(p);
    if (!start) return null;
    const { exercise, insteadOf } = start;
    used.add(exercise.id);
    const known = state.exercises[exercise.id];
    // An exercise first done on the way back from a break has its sets cut like the rest.
    const planned = back && !known ? returnSets(p.sets, back.share) : p.sets;
    let np = prescriptionFor(exercise, p.slot, planned, state, ctx, exercise.id === p.exerciseId ? p : undefined, opts.settled);
    np.benchmarkSet = !deloading && !back && benchmarkReady(exercise, known, ctx.profile, opts.now);
    if (insteadOf) np.insteadOf = insteadOf;
    if (deloading) np = lighter(np, ctx);
    return np;
  };

  const personalise = (deloading: boolean) => {
    used.clear();
    const supersets = session.supersets
      .map((ss) => {
        const items = ss.items.map((p) => remap(deloading ? { ...p, sets: Math.max(1, p.sets - 1) } : p, deloading)).filter((p): p is Prescription => p !== null);
        return { ...ss, rounds: items.length > 0 ? Math.max(...items.map((p) => p.sets)) : 0, items };
      })
      .filter((ss) => ss.items.length > 0);
    return { supersets, finisher: session.finisher ? remap(session.finisher, deloading) : null };
  };

  let deload = state.deloadRemaining > 0;
  let done = personalise(deload);
  const left = (x: typeof done) =>
    opts.settled ? 0 : Math.max(0, ...[...x.supersets.flatMap((ss) => ss.items), ...(x.finisher ? [x.finisher] : [])].map((p) => state.exercises[p.exerciseId]?.returning?.left ?? 0));
  // Coming back from a break is already easier: a deload waits for it.
  if (deload && left(done) > 0) {
    deload = false;
    done = personalise(false);
  }
  const comeback = back !== null || left(done) > 0;
  const easeBack: SessionPlan["easeBack"] = comeback
    ? { first: back !== null, ...(back ? { days: away, ...(opts.medicalBreak ? { medical: true } : {}) } : {}), cut: back?.cut ?? 0, left: Math.max(left(done), back?.sessions ?? 0) }
    : undefined;
  const deloadReason = deload ? (state.deloadReason ?? "strain") : undefined;
  return fitToBudget({ ...session, ...done, deload, comeback, ...(easeBack ? { easeBack } : {}), ...(deloadReason ? { deloadReason } : {}) });
}

/** Why someone wants a different exercise; each wants different options first. */
export type SwapReason = "busy" | "hard" | "balance" | "dislike";

const TIER_RANK = { default: 0, optional: 1, advanced: 2, retired: 3 } as const;

/**
 * Other exercises that do the same job and that the user can do with their equipment, best match
 * first: same family, then the planner's own choices before optional branches and advanced skills.
 * The reason reorders them: equipment busy or missing puts different equipment first; too hard puts
 * easier and more stable options first (no advanced skills); balance puts two-sided options first.
 */
export function alternativesFor(p: Prescription, ctx: EngineContext, excludeIds: string[] = [], reason?: SwapReason, profile?: TrainingProfile): Exercise[] {
  const current = getExercise(p.exerciseId);
  const exclude = new Set([p.exerciseId, ...excludeIds]);
  const isolationFamily = (e: Exercise) => current.pattern !== "isolation" || e.family === current.family;
  let options = ctx.pool.exercises.filter((e) => e.pattern === p.pattern && !exclude.has(e.id) && isolationFamily(e));
  if (reason === "hard" || reason === "balance") options = options.filter((e) => e.tier !== "advanced");
  // Options that spare a recently painful area come first, whatever the reason.
  const cautioned = (e: Exercise) => (profile && cautionAreasFor(profile, e.id).length > 0 ? 1 : 0);
  const key = (e: Exercise): number[] => [cautioned(e), ...byReason(e)];
  const byReason = (e: Exercise): number[] => {
    const family = e.family === current.family ? 0 : 1;
    // Entry regressions (wall push-ups, sit-to-stands) are for when it's too hard, not a first offer.
    const tier = TIER_RANK[e.tier] + (e.ladderLevel === 0 && reason !== "hard" ? 0.5 : 0);
    switch (reason) {
      case "busy":
        return [e.loadType === current.loadType ? 1 : 0, family, tier];
      case "hard": {
        const easierRung = e.ladder === current.ladder && e.ladderLevel < current.ladderLevel ? 0 : 1;
        const stable = e.unilateral ? 1 : 0;
        return [easierRung, family, stable, tier];
      }
      case "balance":
        return [e.unilateral ? 1 : 0, family, tier];
      default:
        return [family, tier];
    }
  };
  return options
    .map((e) => ({ e, k: key(e) }))
    .sort((a, b) => {
      for (let i = 0; i < a.k.length; i++) if (a.k[i] !== b.k[i]) return a.k[i]! - b.k[i]!;
      return a.e.ladder === b.e.ladder ? a.e.ladderLevel - b.e.ladderLevel : a.e.ladder.localeCompare(b.e.ladder);
    })
    .map((x) => x.e);
}

/**
 * Swap an exercise for this session only, keeping the slot and the number of sets. With the training profile, the
 * new exercise gets the same caution as any planned exercise that loads a recently painful area.
 */
export function swapPrescription(p: Prescription, newExerciseId: string, state: TrainingState, ctx: EngineContext, profile?: TrainingProfile, now?: number): Prescription {
  // Picked by name, so its easier entry version still comes first, but a heavy lightest weight is their call.
  const picked = getExercise(newExerciseId);
  const start = startWith(picked, state.exercises, ctx, (id) => ctx.pool.exercises.some((e) => e.id === id));
  const { exercise, insteadOf } = start?.insteadOf?.why === "entry" ? start : { exercise: picked, insteadOf: undefined };
  const np = prescriptionFor(exercise, p.slot, p.sets, state, ctx);
  if (insteadOf) np.insteadOf = insteadOf;
  np.benchmarkSet = p.benchmarkSet && benchmarkReady(exercise, state.exercises[exercise.id], ctx.profile, now);
  // A recently painful area keeps its check-in whichever exercise loads it.
  return profile ? markCaution(np, profile) : np;
}

export interface ExerciseChange {
  slot: string;
  exerciseId: string;
  nextExerciseId: string;
  action: ProgressionAction | "skipped" | "deload" | "comeback";
  reason: string;
  next: { loadKg: number | null; targetReps: number; repRange: [number, number] };
}

export interface RecordResult {
  state: TrainingState;
  changes: ExerciseChange[];
  deloadStarted: boolean;
  deloadFinished: boolean;
}

function progressFromPrescription(p: Prescription, ctx: EngineContext): ExerciseProgress {
  return {
    ...freshProgress(getExercise(p.exerciseId), ctx),
    loadKg: p.loadKg,
    repRange: p.repRange,
    targetRir: p.targetRir,
    targetReps: p.targetReps,
    ...(p.insteadOf?.why === "too_heavy" ? { standsFor: p.insteadOf.id } : {}),
  };
}

function hasEasierOption(p: Prescription, ctx: EngineContext): boolean {
  if (p.loadKg !== null && prevOwnedLoad(p.loadKg, ctx.loadsFor(getExercise(p.exerciseId))) !== null) return true;
  return ladderNeighbour(getExercise(p.exerciseId), ctx, -1) !== null;
}

/** Grinder share above which a session counts as strained, and how many in a row trigger a deload. */
export const STRAIN_THRESHOLD = 0.5;
export const STRAINED_SESSIONS_FOR_DELOAD = 3;

/**
 * Fold a finished strength session into the training state: progress each
 * exercise, apply ladder moves everywhere that exercise is programmed, and
 * start a reactive deload when recent sessions have been grinds.
 */
export function recordSession(state: TrainingState, session: SessionPlan, logs: SetLog[], ctx: EngineContext): RecordResult {
  if (session.kind !== "strength") return { state, changes: [], deloadStarted: false, deloadFinished: false };
  // The first session back brings every weight down, the ones not trained today included.
  const next = cloneState(session.easeBack?.days !== undefined ? beginReturn(state, session.easeBack.days, ctx, session.easeBack.medical) : state);
  const times = logs.flatMap((l) => (l.at !== undefined ? [l.at] : []));
  const at = times.length > 0 ? Math.max(...times) : undefined;
  const changes: ExerciseChange[] = [];
  const prescriptions = prescriptionsOf(session);

  const processed = new Set<string>();
  for (const p of prescriptions) {
    // Each exercise is progressed once per session, from all of its sets.
    if (processed.has(p.exerciseId)) continue;
    processed.add(p.exerciseId);
    const sets = logs.filter((l) => l.exerciseId === p.exerciseId);
    const progress = next.exercises[p.exerciseId] ?? progressFromPrescription(p, ctx);
    const snapshot = (x: ExerciseProgress) => ({ loadKg: x.loadKg, targetReps: x.targetReps, repRange: x.repRange });
    if (sets.length === 0) {
      changes.push({ slot: p.slot, exerciseId: p.exerciseId, nextExerciseId: p.exerciseId, action: "skipped", reason: "Not logged this time.", next: snapshot(progress) });
      continue;
    }

    let result: ProgressionResult;
    let action: ExerciseChange["action"];
    const pain = sets.some((l) => l.painFlag);
    const usual = progressExercise(progress, sets, ctx, p.sets);
    if (session.deload && !pain && usual.action !== "load_down" && usual.action !== "ladder_down") {
      // Easier sessions don't move anything up; they only refresh the strength estimate.
      const performed = { ...progress, e1rmKg: usual.performed.e1rmKg, bestE1rmKg: usual.performed.bestE1rmKg, timesPerformed: progress.timesPerformed + 1 };
      result = { next: performed, performed, action: "hold", reason: "Deload: holding steady while you recover." };
      action = "deload";
    } else if (p.benchmarkSet && !progress.calibrated) {
      result = calibrate(progress, sets, ctx);
      action = result.action;
    } else if (p.caution && !progress.painCheck) {
      // A recently painful area this exercise loads: judged like an exercise that hurt itself, so
      // nothing gets heavier, but it isn't marked as having hurt unless it did.
      result = progressExercise({ ...progress, painCheck: true }, sets, ctx, p.sets);
      if (!pain) {
        result = { ...result, next: { ...result.next, painCheck: false }, performed: { ...result.performed, painCheck: false } };
        if (result.action === "hold" && result.reason.startsWith("Pain-free")) {
          result.reason = `Felt fine. Held steady while your ${areaName(p.caution)} settles.`;
        }
      }
      action = result.action;
    } else {
      result = usual;
      action = progress.returning && result.action === "hold" ? "comeback" : result.action;
    }

    // Counted against the record as it was: easier versions, benchmarks and coming back all wait on good sessions.
    const verdict = judge(progress, sets, p.sets);
    const counted = (x: ExerciseProgress) => withExposure(x, verdict, at, !p.sore);
    const stays = result.next.exerciseId === p.exerciseId;
    result = { ...result, performed: counted(result.performed), next: stays ? counted(result.next) : result.next };

    next.exercises[p.exerciseId] = result.performed;
    if (result.next.exerciseId !== p.exerciseId) {
      // Keep what we already know about the new exercise; otherwise start from the converted load.
      const known = next.exercises[result.next.exerciseId];
      next.exercises[result.next.exerciseId] = known
        ? { ...known, ...(result.action === "ladder_up" ? { targetReps: known.repRange[0] } : {}), ...(result.next.standsFor ? { standsFor: result.next.standsFor } : {}) }
        : result.next;
      redirect(next, p.exerciseId, result.next.exerciseId);
    } else {
      next.exercises[p.exerciseId] = result.next;
    }
    changes.push({
      slot: p.slot,
      exerciseId: p.exerciseId,
      nextExerciseId: result.next.exerciseId,
      action,
      reason: result.reason,
      next: snapshot(next.exercises[result.next.exerciseId]!),
    });
  }

  let deloadStarted = false;
  let deloadFinished = false;
  if (session.deload) {
    next.deloadRemaining = Math.max(0, next.deloadRemaining - 1);
    deloadFinished = next.deloadRemaining === 0;
    if (deloadFinished) {
      delete next.deloadReason;
      next.sessionsSinceDeload = 0;
    }
  } else if (session.comeback) {
    // A break of two weeks or more is rest enough; the count towards a planned light week restarts.
    next.sessionsSinceDeload = 0;
  } else {
    const byId = new Map(prescriptions.map((p) => [p.exerciseId, p]));
    const counted = logs.filter((l) => {
      const p = byId.get(l.exerciseId);
      return p !== undefined && p.loadType !== "time";
    });
    if (counted.length > 0) {
      // A set below the range only counts as a grind when an easier option exists; on the
      // easiest rung with the lightest weight, building up from below the range is the plan.
      const canEase = new Map([...byId.values()].map((p) => [p.exerciseId, hasEasierOption(p, ctx)]));
      const grinders = counted.filter((l) => l.rir === 0 || (l.reps < byId.get(l.exerciseId)!.repRange[0] && canEase.get(l.exerciseId))).length;
      next.strain = [...next.strain, grinders / counted.length].slice(-6);
    }
    next.sessionsSinceDeload = (next.sessionsSinceDeload ?? 0) + 1;
    const recent = next.strain.slice(-STRAINED_SESSIONS_FOR_DELOAD);
    const dueWeeks = SCHEDULED_DELOAD_WEEKS[ctx.volumeLevel];
    const strained = recent.length === STRAINED_SESSIONS_FOR_DELOAD && recent.every((s) => s >= STRAIN_THRESHOLD);
    const due = dueWeeks !== null && next.sessionsSinceDeload >= dueWeeks * Math.max(1, ctx.strengthPerWeek);
    if (strained || due) {
      next.deloadRemaining = Math.max(1, ctx.strengthPerWeek);
      next.deloadReason = strained ? "strain" : "scheduled";
      next.strain = [];
      deloadStarted = true;
    }
  }
  next.strengthSessionsLogged += 1;
  return { state: next, changes, deloadStarted, deloadFinished };
}
