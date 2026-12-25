import { STARTING_LOAD_RATIO } from "@repcurve/exercises";
import { availableLoadsKg, loadForReps, loadUnitsFor, roundDownToOwned } from "@repcurve/shared";
import type { Equipment, Exercise, Profile, Rir, TrainingLevel } from "@repcurve/shared";
import { MAX_OVER, ageLoadFactor, experienceLoadFactor, loadBodyweightKg } from "./care.js";
import { defaultTargetReps } from "./prescribe.js";

/** Exercises with a weight to choose: dumbbells, a barbell, or a machine or cable stack. */
export function isLoaded(e: Pick<Exercise, "loadType">): boolean {
  return e.loadType === "dumbbell_pair" || e.loadType === "single_dumbbell" || e.loadType === "barbell" || e.loadType === "machine" || e.loadType === "cable";
}

/** Reps the starting load is aimed at: a third of the way into the range. */
export function startingTargetReps(repRange: [number, number]): number {
  return Math.round((repRange[0] * 2 + repRange[1]) / 3);
}

/** The weight a first set aims for when nothing is known about the exercise, before rounding (rules 4 to 10). */
export function coldTargetKg(e: Exercise, profile: Profile, level: TrainingLevel): number {
  const ratio = STARTING_LOAD_RATIO[e.id]?.[profile.sex] ?? 0.1;
  return ratio * loadBodyweightKg(profile) * experienceLoadFactor(profile, level, e) * ageLoadFactor(profile.age, e);
}

export interface StartingPoint {
  loadKg: number | null;
  /** Reps (or seconds) to aim for: the bottom of the range when the lightest weight is a little over the target. */
  targetReps: number;
  /** Even the lightest weight is too far over the target to start with (rule 16). */
  tooHeavy: boolean;
}

/** Where an exercise with no history starts: the largest weight at or under the target, never rounded up unless nothing lighter exists. */
export function startingPoint(e: Exercise, profile: Profile, equipment: Equipment, level: TrainingLevel, repRange: [number, number]): StartingPoint {
  const targetReps = defaultTargetReps(repRange, e.loadType);
  const owned = isLoaded(e) ? availableLoadsKg(e, equipment, loadUnitsFor(profile, equipment)) : [];
  if (owned.length === 0) return { loadKg: null, targetReps, tooHeavy: false };
  const target = coldTargetKg(e, profile, level);
  const loadKg = roundDownToOwned(target, owned)!;
  const over = loadKg > target + 1e-9;
  return { loadKg, targetReps: over ? repRange[0] : targetReps, tooHeavy: loadKg > target * MAX_OVER + 1e-9 };
}

/**
 * Starting load for an exercise. If an e1RM is known, derive the load for the lower part of the rep
 * range at the target RIR; otherwise use the cautious estimate above. Always a load that can be set (an
 * owned dumbbell, a plate step on the bar, a stack setting), and never below the lightest one.
 */
export function startingLoadKg(
  e: Exercise,
  profile: Profile,
  equipment: Equipment,
  level: TrainingLevel,
  repRange: [number, number],
  targetRir: Rir,
  e1rmKg?: number,
): number | null {
  if (!isLoaded(e)) return null;
  if (!e1rmKg || e1rmKg <= 0) return startingPoint(e, profile, equipment, level, repRange).loadKg;
  return roundDownToOwned(loadForReps(e1rmKg, startingTargetReps(repRange), targetRir), availableLoadsKg(e, equipment, loadUnitsFor(profile, equipment)));
}

export function repRangeFor(e: Exercise, level: TrainingLevel): [number, number] {
  if (e.loadType === "time") return e.unilateral ? [20, 45] : [30, 60];
  if (e.family === "anti_rotation") return [8, 12];
  if (e.pattern === "core") return [8, 15];
  // Unassisted bodyweight pulling: few reps to start; negatives are slow and fewer still.
  if (e.pattern === "vertical_pull" && e.loadType === "bodyweight" && !e.assisted) return e.ladder === "vpull_negative" ? [3, 6] : [3, 10];
  // Walkouts and sliding curls are hard for their reps; leg curls on a machine use the isolation range.
  if (e.family === "knee_flexion" && e.loadType === "bodyweight") return [6, 15];
  if (e.pattern === "isolation") return [10, 20];
  // One-sided sets take twice as long, so they stay in a lower range per side.
  if (e.unilateral && e.loadType !== "band") return e.loadType === "bodyweight" ? [6, 15] : [6, 12];
  if (e.loadType === "bodyweight") return [8, 20];
  if (e.loadType === "band") return [10, 20];
  return level === "novice" ? [8, 15] : [6, 12];
}
