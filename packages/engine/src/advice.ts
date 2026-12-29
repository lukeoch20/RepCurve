import { getExercise } from "@repcurve/exercises";
import { e1RM, formatLoad, nextOwnedLoad, prevOwnedLoad, repsAtLoad } from "@repcurve/shared";
import type { SetLog } from "@repcurve/shared";
import { MAX_OVER } from "./care.js";
import type { EngineContext } from "./context.js";
import { easierVersion, feelOf } from "./progression.js";
import { isLoaded } from "./loads.js";
import { clamp } from "./prescribe.js";
import type { Prescription } from "./types.js";

export interface SetAdvice {
  /** Suggested load for the next set (kg per dumbbell), or null for bodyweight work. */
  loadKg: number | null;
  /** Suggested reps (or seconds) for the next set. */
  targetReps: number;
  tone: "good" | "adjust" | "stop";
  message: string;
}

/**
 * In-workout coaching after each logged set: keep going, a step lighter straight away, or stop. The
 * weight only goes up within a session once, the first time an exercise is done from an estimated
 * weight and by no more than a quarter; every other increase waits for the next session.
 */
export function adviseNextSet(p: Prescription, done: SetLog[], ctx: EngineContext): SetAdvice {
  const sets = done.filter((s) => s.exerciseId === p.exerciseId).sort((a, b) => a.setIndex - b.setIndex);
  const last = sets[sets.length - 1];
  const [lo, hi] = p.repRange;
  if (!last) return { loadKg: p.loadKg, targetReps: p.targetReps, tone: "good", message: "" };
  if (last.painFlag) {
    return {
      loadKg: p.loadKg,
      targetReps: p.targetReps,
      tone: "stop",
      message: "Stop this one for today. Next time it's a step lighter, and you'll be asked how it feels first. Sharp or lingering pain is worth getting checked.",
    };
  }

  const e = getExercise(p.exerciseId);
  const units = ctx.loadUnits;
  const rirT = p.targetRir;
  const fmt = (w: number) => formatLoad(w, e.loadType, units);
  const unit = e.loadType === "time" ? "seconds" : "reps";
  const owned = ctx.loadsFor(e);

  const feel = feelOf(last);
  const tooHard = feel === "form" ? "Your form went." : feel === "hard" ? "Nothing left in reserve." : last.reps < lo ? `That's under ${lo} ${unit}.` : null;
  const bench = p.benchmarkSet && sets.length === 1;

  if (isLoaded(e) && last.loadKg !== null) {
    const e1 = e1RM(last.loadKg, last.reps, last.rir);
    const fit = (w: number) => clamp(repsAtLoad(e1, w) - rirT, lo, hi);
    const same = { loadKg: last.loadKg, tone: "good" as const };
    if (tooHard) {
      const prev = prevOwnedLoad(last.loadKg, owned);
      if (prev !== null) return { loadKg: prev, targetReps: fit(prev), tone: "adjust", message: `${tooHard} Drop to ${fmt(prev)} for the next set.` };
      return { ...same, targetReps: Math.max(1, Math.min(last.reps, lo)), tone: "adjust", message: nothingLighter(tooHard, easierVersion(e, ctx)?.name) };
    }
    if (bench) return { ...same, targetReps: fit(last.loadKg), message: `Benchmark logged. Stay at ${fmt(last.loadKg)} today; your next session uses the new working weight.` };
    const up = nextOwnedLoad(last.loadKg, owned);
    const first = sets[0]!.loadKg;
    const raised = first !== null && last.loadKg > first + 1e-6;
    if (p.coldStart && sets.length < p.sets && !raised && feel === "easy" && last.reps >= hi && up !== null && up <= last.loadKg * MAX_OVER + 1e-6) {
      return { loadKg: up, targetReps: lo, tone: "adjust", message: `Plenty left, so the first guess was light. Try ${fmt(up)} for the next set.` };
    }
    return { ...same, targetReps: clamp(last.reps, lo, hi), message: feel === null ? "Logged. Same again next round." : "Good set. Same weight next round." };
  }

  if (tooHard) return { loadKg: null, targetReps: Math.max(1, Math.min(last.reps, lo)), tone: "adjust", message: nothingLighter(tooHard, easierVersion(e, ctx)?.name) };
  if (bench) {
    const target = clamp(last.reps + last.rir - rirT, lo, hi);
    return { loadKg: null, targetReps: target, tone: "good", message: `Benchmark logged. Aim for ${target} ${unit} on the rest.` };
  }
  return { loadKg: null, targetReps: clamp(last.reps, lo, hi), tone: "good", message: "Good set. Same again next round." };
}

/** After a set that was too much with no lighter weight to go to. */
function nothingLighter(why: string, easier: string | undefined): string {
  return `${why} There's nothing lighter, so do fewer clean reps, or skip the rest.${easier ? ` Next time you'll do ${easier} instead.` : ""}`;
}
