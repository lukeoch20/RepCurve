import type { Core } from "./types";

/**
 * Body weight read from Apple Health. Apple doesn't allow health data in iCloud, and everything the
 * app saves is in the iPhone's backup, so this one number is kept apart: `core.healthWeight` marks
 * that `profile.bodyweightKg` came from Health and holds the weight the person typed themselves.
 * What's saved, exported or copied has the typed weight; the one from Health stays in a file that
 * backups leave out (store/nativeStore.ts).
 */

/** Use a weight read from Apple Health, remembering the typed one. */
export function withHealthWeight(core: Core, kg: number): Core {
  if (!Number.isFinite(kg) || kg < 25 || kg > 320) return core;
  return { ...core, profile: { ...core.profile, bodyweightKg: kg }, healthWeight: core.healthWeight ?? { typedKg: core.profile.bodyweightKg } };
}

/** The setup as it may be saved or shared: with the weight the person typed. */
export function withoutHealthWeight(core: Core): Core {
  const { healthWeight, ...rest } = core;
  return healthWeight ? { ...rest, profile: { ...core.profile, bodyweightKg: healthWeight.typedKg } } : core;
}

/** The setup form shows whole numbers, so a weight this close is the one from Health, unchanged. */
export const SAME_WEIGHT_KG = 0.5;
