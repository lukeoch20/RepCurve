import type { Profile } from "@repcurve/shared";

/**
 * Extra care with where people start and how they come back after a break. The limits only lower
 * first loads and returns; from there loads follow what the person logs, as for everyone else.
 *
 * The numbers are approved product decisions (2026-12-24), not published figures. [verify]
 */

/** Body weight counts towards first loads up to this BMI: past it, more weight isn't more strength. */
export const LOAD_BMI_CAP = 30;

/** The body weight first loads are worked out from. */
export function loadBodyweightKg(p: Pick<Profile, "bodyweightKg" | "heightCm">): number {
  const m = p.heightCm / 100;
  return m > 0 ? Math.min(p.bodyweightKg, LOAD_BMI_CAP * m * m) : p.bodyweightKg;
}

/** Share of the usual first load for a person's age. */
export function ageLoadFactor(age: number): number {
  if (age >= 75) return 0.6;
  if (age >= 65) return 0.75;
  return 1;
}

/** Under this age there are no benchmark sets (as many reps as possible). */
export const BENCHMARK_MIN_AGE = 18;

/** Weeks of training before the first benchmark sets, or null for no benchmark sets at all. */
export function benchmarkDelayWeeks(age: number): number | null {
  if (age < BENCHMARK_MIN_AGE) return null;
  if (age >= 75) return 4;
  if (age >= 65) return 2;
  return 0;
}

/** Someone 65 or over who has never trained: steady cardio first, then gentler intervals. */
export const gentleCardio = (p: Pick<Profile, "age" | "trainingHistory">): boolean => p.age >= 65 && p.trainingHistory === "never";
/** Weeks of steady cardio before a gentle starter's first intervals. */
export const STEADY_CARDIO_WEEKS = 4;

/** How a return after a long break is eased. */
export interface ReturnPlan {
  /** Share taken off working weights. */
  cut: number;
  /** Weeks of easier sessions, the first one back included. */
  weeks: number;
  /** Working weights get a new benchmark set once the easier weeks are done. */
  retest: boolean;
}

/** The plan for a break of this many days, or null under four weeks (see COMEBACK_DAYS for those). */
export function returnPlan(daysAway: number): ReturnPlan | null {
  if (daysAway > 26 * 7) return { cut: 0.4, weeks: 2, retest: true };
  if (daysAway >= 8 * 7) return { cut: 0.2, weeks: 2, retest: false };
  if (daysAway >= 4 * 7) return { cut: 0.1, weeks: 1, retest: false };
  return null;
}
