import type { Exercise, Profile, TrainingLevel } from "@repcurve/shared";

/**
 * Where people start and how they come back after a break: the numbers of the starting-weight and
 * progression plan (docs/LOADING.md, approved 2026-12-24; rule numbers refer to it). Most of the exact
 * values are product decisions, not published figures. [verify]
 */

const EPS = 1e-9;

/** Body weight counts towards first loads up to this BMI: past it, more weight isn't more strength. */
export const LOAD_BMI_CAP = 30;

/** The body weight first loads are worked out from (rule 4). */
export function loadBodyweightKg(p: Pick<Profile, "bodyweightKg" | "heightCm">): number {
  const m = p.heightCm / 100;
  return m > 0 ? Math.min(p.bodyweightKg, LOAD_BMI_CAP * m * m) : p.bodyweightKg;
}

export const ADULT_AGE = 18;

/** Never trained, or under 18: starts as a first-time lifter on anything without a recorded weight (rules 6 and 8). */
export const firstTimer = (p: Pick<Profile, "age" | "trainingHistory">): boolean => p.trainingHistory === "never" || p.age < ADULT_AGE;

/** 65 or over, and didn't get there training here. */
const startsOlder = (p: Pick<Profile, "age" | "trainedBefore65">): boolean => p.age >= 65 && p.trainedBefore65 !== true;

/** A first-time lifter who starts on the easiest movements: 65 or over, or BMI 35 or more (rule 12). */
export function needsEasiestEntry(p: Pick<Profile, "age" | "trainedBefore65" | "trainingHistory" | "bodyweightKg" | "heightCm">): boolean {
  const m = p.heightCm / 100;
  return firstTimer(p) && (startsOlder(p) || (m > 0 && p.bodyweightKg / (m * m) >= 35 - EPS));
}

type Kind = Pick<Exercise, "pattern" | "family">;

/** Squats, lunges, hinges, deadlifts, bridges and hip thrusts. */
export const isLowerCompound = (e: Kind): boolean => e.pattern === "squat" || e.pattern === "hinge";

const LOWER_ISOLATION = new Set(["knee_extension", "knee_flexion", "calf", "hip_abduction", "hip_adduction"]);
const isLowerBody = (e: Kind): boolean => isLowerCompound(e) || LOWER_ISOLATION.has(e.family);

/** Rule 7. */
export const LEVEL_LOAD_MULTIPLIER: Record<TrainingLevel, number> = { novice: 1, intermediate: 1.2, advanced: 1.4 };

/** Share of the usual first load for a person's training background (rules 6 to 8). */
export function experienceLoadFactor(p: Pick<Profile, "age" | "trainingHistory">, level: TrainingLevel, e: Kind): number {
  if (firstTimer(p)) return isLowerCompound(e) ? 0.7 : 0.85;
  return LEVEL_LOAD_MULTIPLIER[level];
}

/** Share of the usual first load for a person's age, by the part of the body trained (rule 9). */
export function ageLoadFactor(age: number, e: Kind): number {
  if (age >= 75) return isLowerBody(e) ? 0.6 : 0.7;
  if (age >= 65) return isLowerBody(e) ? 0.7 : 0.8;
  return 1;
}

/** A first weight may be this much over its target when nothing lighter is owned (rules 15 and 16), and one increase this big needs more proof (rule 35). */
export const MAX_OVER = 1.25;

/** Most working sets of an exercise a first-time lifter does, by how often they've done it before (rule 31). */
export const firstTimeSetCap = (p: Pick<Profile, "age" | "trainingHistory">, timesPerformed: number): number =>
  firstTimer(p) && timesPerformed < 2 ? timesPerformed + 1 : Infinity;

/**
 * Most reps a set builds to at the current weight before a step over MAX_OVER. A big jump needs reps in
 * hand, but not endless ones: arm and shoulder exercises top out at 20 as they always do, presses, rows,
 * squats and hinges with weights at 15, and two-sided bodyweight ones (push-ups) at 25. One-sided sets
 * stay in their own range. Judgement calls; see docs/LOADING.md. [verify]
 */
export function repsBeforeBigStep(e: Pick<Exercise, "pattern" | "loadType" | "unilateral" | "assisted">, usual: number): number {
  if (e.unilateral || e.assisted || e.loadType === "time" || e.loadType === "band" || e.pattern === "core") return usual;
  if (e.pattern === "isolation") return usual;
  return Math.max(usual, e.loadType === "bodyweight" ? 25 : 15);
}

/** Good sessions in a row on an easier entry version before the planned exercise takes over (rule 13). */
export const UNLOCK_SESSIONS = 2;

/** Good sessions, and days since the first, before a benchmark set (rules 37 to 39). Null: never (under 18). */
export function benchmarkGate(age: number): { sessions: number; days: number } | null {
  if (age < ADULT_AGE) return null;
  if (age >= 75) return { sessions: 5, days: 21 };
  if (age >= 65) return { sessions: 3, days: 14 };
  return { sessions: 3, days: 7 };
}

/** Days off after which training eases back in. */
export const COMEBACK_DAYS = 14;

/** Hardest effort (1–10) in the first cardio session after COMEBACK_DAYS without any. */
export const CARDIO_RETURN_EFFORT = 5;

/** How training resumes after a break (rules 17 to 24). */
export interface ReturnPlan {
  /** Share taken off working weights, once. */
  cut: number;
  /** Share of the usual sets, or null for one set fewer where there are three or more. */
  share: number | null;
  /** Good sessions of each exercise at the reduced sets before it's back to normal. */
  sessions: number;
  /** Weights are worked out afresh, never above the cut one. */
  reestimate: boolean;
}

/** First day of each tier in returnPlan. */
const TIER_DAYS = [COMEBACK_DAYS, 28, 56, 112, 182, 365];

/**
 * The plan for a break of this many days, or null under two weeks. After an illness, injury or surgery
 * (`medical`) it's the next longer tier's, and at least the 8 to 16 week one's: a judgement call. [verify]
 */
export function returnPlan(daysAway: number, age: number, medical = false): ReturnPlan | null {
  if (medical && daysAway >= COMEBACK_DAYS) {
    const next = TIER_DAYS.find((d) => d > daysAway) ?? daysAway;
    return returnPlan(Math.max(56, next), age);
  }
  const extra = age >= 65 && daysAway >= 112 ? 0.05 : 0;
  const plan = (cut: number, share: number | null, sessions: number, reestimate = false): ReturnPlan => ({ cut: cut + extra, share, sessions, reestimate });
  if (daysAway >= 365) return plan(0.4, 0.5, 4, true);
  if (daysAway >= 182) return plan(0.3, 0.5, 4);
  if (daysAway >= 112) return plan(0.2, 0.5, 3);
  if (daysAway >= 56) return plan(0.15, 0.75, 2);
  if (daysAway >= 28) return plan(0.1, 0.75, 2);
  if (daysAway >= COMEBACK_DAYS) return plan(0, null, 1);
  return null;
}

/** Sets while coming back: halves round up, and there's always one (rule 25). */
export function returnSets(sets: number, share: number | null): number {
  if (share === null) return sets >= 3 ? sets - 1 : sets;
  return Math.max(1, Math.floor(sets * share + 0.5 + EPS));
}

/** Someone 65 or over who has never trained: low-impact cardio, and intervals that build up slowly. */
export const gentleCardio = (p: Pick<Profile, "age" | "trainedBefore65" | "trainingHistory">): boolean => startsOlder(p) && p.trainingHistory === "never";

/** Effort for a gentle starter's cardio, by interval sessions done well so far (rules 42 to 44). */
export function gentleEffort(intervalsDone: number): { target: number; max: number } {
  if (intervalsDone < 6) return { target: 4, max: 5 };
  if (intervalsDone < 12) return { target: 5, max: 6 };
  return { target: 6, max: 7 };
}
