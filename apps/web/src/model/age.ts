import { PROMOTION_SESSIONS } from "@repcurve/engine";
import type { Profile } from "@repcurve/shared";
import type { Core } from "./types";

/**
 * Age keeps up with the years. People type their age once, so it goes up by one on each anniversary
 * of the day they typed it. Without a birthday it can be up to a year behind, never ahead.
 *
 * It's always worked out again from what was typed, so a phone with its date wrong for a while puts
 * itself right.
 */

export const MAX_AGE = 100;
/** From here the rules for people starting out older apply (docs/LOADING.md, rules 12 and 41 to 44). */
const OLDER = 65;

/** Whole years between two moments, by the calendar on this phone. */
export function yearsBetween(from: number, to: number): number {
  const a = new Date(from);
  const b = new Date(to);
  const before = b.getMonth() < a.getMonth() || (b.getMonth() === a.getMonth() && b.getDate() < a.getDate());
  return Math.max(0, b.getFullYear() - a.getFullYear() - (before ? 1 : 0));
}

/** The age typed and when. Setups from before it was kept count from their first day. */
const entered = (core: Core): { age: number; at: number } => core.ageEntered ?? { age: core.profile.age, at: Date.parse(core.startedAt) };

/**
 * `profile` for someone whose setup was `core`, noting when they reached 65 already trained here: the
 * rules for starting out at 65 or over aren't for them, though "never trained" is what they once said.
 */
export function withTrained(core: Core, profile: Profile): Profile {
  const { trainedBefore65: _, ...rest } = profile;
  if (profile.age < OLDER) return rest;
  const before = core.profile.trainedBefore65 === true || (core.profile.age < OLDER && core.state.strengthSessionsLogged >= PROMOTION_SESSIONS.fromNever);
  return before ? { ...rest, trainedBefore65: true } : rest;
}

/** The setup with the age it is by now; the same object when it hasn't changed. */
export function withAgeNow(core: Core, now: number): Core {
  const e = entered(core);
  const age = Math.max(e.age, Math.min(MAX_AGE, e.age + yearsBetween(e.at, now)));
  if (!Number.isFinite(age) || age === core.profile.age) return core;
  return { ...core, profile: withTrained(core, { ...core.profile, age }), ageEntered: e };
}
