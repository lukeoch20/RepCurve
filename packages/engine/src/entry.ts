import { getExercise } from "@repcurve/exercises";
import type { Exercise, Profile } from "@repcurve/shared";
import { firstTimer, needsEasiestEntry } from "./care.js";
import type { EngineContext } from "./context.js";
import { isLoaded, repRangeFor, startingPoint } from "./loads.js";
import { classOf } from "./pool.js";
import type { ExerciseProgress } from "./progression.js";
import type { Prescription } from "./types.js";

/**
 * What to do in place of a planned exercise the person has never done: an easier version to learn the
 * movement on, or something lighter when their lightest weight is too heavy to start with.
 */

const PUSH_UPS = new Set(["push_up", "knee_push_up", "feet_elevated_push_up"]);

/** Easier versions a first-time lifter does before this exercise, best first (rules 11 and 12). Empty when it needs none. */
export function entryVersions(e: Exercise, profile: Profile): string[] {
  if (!firstTimer(profile)) return [];
  if (e.family === "lunge") return ["supported_split_squat"];
  if (e.id === "db_single_leg_rdl") return ["supported_staggered_hinge"];
  if (!needsEasiestEntry(profile)) return [];
  // The leg press is seated and supported already; without a chair, a squat without weight is the easiest there is.
  if (e.family === "squat" && e.id !== "leg_press") return ["sit_to_stand", "bodyweight_squat"];
  if (e.family === "bridge") return ["glute_bridge"];
  if (PUSH_UPS.has(e.id)) return ["incline_push_up"];
  return [];
}

const LATERAL = ["band_lateral_raise", "unloaded_lateral_raise"];
const CURL = ["band_curl", "self_resisted_curl"];
const OVERHEAD = ["band_overhead_press", "unloaded_overhead_press"];
const PRESS = ["incline_push_up", "wall_push_up"];
/** First choices when the lightest weight is too heavy; others of the same kind follow. */
const LIGHTER: Record<string, string[]> = {
  db_lateral_raise: LATERAL,
  single_arm_dumbbell_lateral_raise: LATERAL,
  band_lateral_raise: LATERAL.slice(1),
  db_curl: CURL,
  single_arm_dumbbell_curl: CURL,
  dumbbell_hammer_curl: CURL,
  band_curl: CURL.slice(1),
  db_overhead_press: OVERHEAD,
  single_arm_db_overhead_press: OVERHEAD,
  band_overhead_press: OVERHEAD.slice(1),
  db_overhead_triceps_extension: ["band_triceps_pressdown", "wall_triceps_extension"],
  band_triceps_pressdown: ["wall_triceps_extension"],
  db_bench_press: PRESS,
  db_floor_press: PRESS,
  single_arm_dumbbell_floor_press: PRESS,
  incline_dumbbell_bench_press: PRESS,
};

const tooHeavy = (e: Exercise, ctx: EngineContext): boolean => startingPoint(e, ctx.profile, ctx.equipment, ctx.level, repRangeFor(e, ctx.level)).tooHeavy;

/** Exercises of the same kind that are light enough to start with, best first. `unweighted` leaves out other weights. */
export function lighterOptions(e: Exercise, ctx: EngineContext, unweighted = false): Exercise[] {
  const named = LIGHTER[e.id] ?? [];
  const rank = (x: Exercise) => {
    const i = named.indexOf(x.id);
    if (i >= 0) return i;
    const kind = isLoaded(x) ? 10 : classOf(x) === "band" ? 20 : 30;
    return kind + (x.unilateral ? 5 : 0) + (x.ladderLevel === 0 ? 4 : Math.min(3, x.ladderLevel));
  };
  return ctx.pool.exercises
    .filter((x) => x.id !== e.id && x.pattern === e.pattern && x.family === e.family && x.tier === "default" && !(unweighted && isLoaded(x)) && !tooHeavy(x, ctx))
    .sort((a, b) => rank(a) - rank(b));
}

export interface Start {
  exercise: Exercise;
  insteadOf?: NonNullable<Prescription["insteadOf"]>;
}

/**
 * The exercise to do when `e` is planned: itself once it's been done (or its weight is known), else its
 * easier version until that's gone well twice, else something lighter. Null when nothing suitable is free.
 */
export function startWith(e: Exercise, exercises: Record<string, ExerciseProgress>, ctx: EngineContext, usable: (id: string) => boolean): Start | null {
  if (exercises[e.id]) return { exercise: e };
  const inPool = new Set(ctx.pool.exercises.map((x) => x.id));
  const locked = (x: Exercise): string | null => {
    const versions = entryVersions(x, ctx.profile).filter((id) => inPool.has(id));
    return versions.length === 0 || versions[0] === x.id || versions.some((id) => exercises[id]?.unlocked) ? null : versions[0]!;
  };
  const instead = (x: Exercise, why: "entry" | "too_heavy"): Start => ({ exercise: x, insteadOf: { id: e.id, name: e.name, why } });
  const entry = locked(e);
  if (entry) return usable(entry) ? instead(getExercise(entry), "entry") : null;
  if (!tooHeavy(e, ctx)) return { exercise: e };
  const lighter = lighterOptions(e, ctx).find((x) => usable(x.id) && (exercises[x.id] !== undefined || !locked(x)));
  return lighter ? instead(lighter, "too_heavy") : null;
}
