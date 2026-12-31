import type { Core, WeightEntry } from "./types";
import { healthWeights, validWeight, withEntry } from "./weightLog";

/**
 * Body weight read from Apple Health. Apple doesn't allow health data in iCloud, and everything the
 * app saves is in the iPhone's backup, so this weight (and earlier ones read the same way) is kept apart: `core.healthWeight` marks
 * that `profile.bodyweightKg` came from Health and holds the weight the person typed themselves.
 * What's saved, exported or copied has the typed weight; the one from Health stays in a file that
 * backups leave out (store/nativeStore.ts).
 */

/** Use a weight read from Apple Health, remembering the typed one. */
export function withHealthWeight(core: Core, kg: number, log?: WeightEntry[]): Core {
  if (!validWeight(kg)) return core;
  const typedKg = core.healthWeight?.typedKg ?? core.profile.bodyweightKg;
  const kept = log ?? core.healthWeight?.log;
  return { ...core, profile: { ...core.profile, bodyweightKg: kg }, healthWeight: { typedKg, ...(kept?.length ? { log: kept } : {}) } };
}

/** A weight just read from Apple Health, added to the ones read before. */
export function readHealthWeight(core: Core, kg: number, now: number): Core {
  return validWeight(kg) ? withHealthWeight(core, kg, withEntry(healthWeights(core), kg, now)) : core;
}

/** The setup as it may be saved or shared: with the weight the person typed. */
export function withoutHealthWeight(core: Core): Core {
  const { healthWeight, ...rest } = core;
  return healthWeight ? { ...rest, profile: { ...core.profile, bodyweightKg: healthWeight.typedKg } } : core;
}

/** The setup form shows whole numbers, so a weight this close is the one from Health, unchanged. */
export const SAME_WEIGHT_KG = 0.5;
