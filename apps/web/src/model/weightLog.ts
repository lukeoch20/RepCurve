import type { Core, WeightEntry } from "./types";

/**
 * Body weight over time, so strength can be compared with the weight someone was at when they lifted.
 * `core.weights` has the weights the person typed. Ones read from Apple Health are in
 * `core.healthWeight.log`, which is never saved with the rest (model/healthWeight.ts).
 */

const MAX_ENTRIES = 500;
export const MIN_WEIGHT_KG = 25;
export const MAX_WEIGHT_KG = 320;
export const validWeight = (kg: number): boolean => Number.isFinite(kg) && kg >= MIN_WEIGHT_KG && kg <= MAX_WEIGHT_KG;

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/** The log with a weight added. A second one on the same day replaces the first: usually a typo put right. */
export function withEntry(log: WeightEntry[], kg: number, at: number): WeightEntry[] {
  const last = log[log.length - 1];
  if (last && last.kg === kg) return log;
  const kept = last && sameDay(last.at, at) ? log.slice(0, -1) : log;
  const next = [...kept, { at: last && kept.length < log.length ? Math.min(last.at, at) : at, kg }].sort((a, b) => a.at - b.at);
  // The first one stays: it's the weight they started at.
  return next.length > MAX_ENTRIES ? [next[0]!, ...next.slice(next.length - MAX_ENTRIES + 1)] : next;
}

const start = (core: Core) => Date.parse(core.startedAt) || 0;

/** The weights typed, oldest first. Setups from before weights were kept have the one they typed. */
export function typedWeights(core: Core): WeightEntry[] {
  return core.weights?.length ? core.weights : [{ at: start(core), kg: core.healthWeight?.typedKg ?? core.profile.bodyweightKg }];
}

/** The weights read from Apple Health, oldest first. */
export function healthWeights(core: Core): WeightEntry[] {
  if (!core.healthWeight) return [];
  // Read before a log was kept: there's only the weight in use.
  return core.healthWeight.log?.length ? core.healthWeight.log : [{ at: start(core), kg: core.profile.bodyweightKg }];
}

/** Every weight known, oldest first. Never empty. */
export function weightLog(core: Core): WeightEntry[] {
  return [...typedWeights(core), ...healthWeights(core)].sort((a, b) => a.at - b.at);
}

/** The weight at a moment: the latest one by then, or the first one known. */
export function weightAt(log: WeightEntry[], t: number): number {
  let kg = log[0]!.kg;
  for (const w of log) if (w.at <= t) kg = w.kg;
  return kg;
}

/** A weight the person typed. It takes over from one read from Apple Health. */
export function withTypedWeight(core: Core, kg: number, now: number): Core {
  if (!validWeight(kg)) return core;
  const { healthWeight: _, ...rest } = core;
  return { ...rest, profile: { ...core.profile, bodyweightKg: kg }, weights: withEntry(typedWeights(core), kg, now) };
}
