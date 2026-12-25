import { applyState, generateProgram, initialTrainingState, project, type LiftObservation, type Prescription, type Program, type Projection, type SessionPlan } from "@repcurve/engine";
import { findExercise } from "@repcurve/exercises";
import { e1RM } from "@repcurve/shared";
import type { Equipment, Profile } from "@repcurve/shared";
import { contextFor, currentProgram, startingState } from "./plan";
import { plannedBetween, scheduleOf } from "./schedule";
import { DEFAULT_SETTINGS, type Core, type RecentWeight, type SessionRecord, type Settings } from "./types";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function weeksSince(iso: string, now: number): number {
  return Math.max(0, (now - Date.parse(iso)) / WEEK_MS);
}

/** Projection for a profile and equipment before any training (onboarding preview). */
export function previewProjection(profile: Profile, equipment: Equipment, settings: Settings = DEFAULT_SETTINGS, logged = 0): Projection {
  const program = previewProgram(profile, equipment, settings, logged);
  const cardioMinutes = program.template.filter((k) => k === "cardio").length * profile.minutesPerSession;
  return project({ profile, weeklyVolume: program.weeklyVolume, template: program.template, cardioMinutesPerWeek: cardioMinutes });
}

/**
 * The programme for a profile, with the same rest and switch times as real sessions. When an
 * existing user edits their setup, `logged` (strength sessions so far) keeps the volume they've
 * stepped up to.
 */
export function previewProgram(profile: Profile, equipment: Equipment, settings: Settings = DEFAULT_SETTINGS, logged = 0): Program {
  return generateProgram(
    { profile, equipment },
    { weeks: 2, createdAt: "preview", restSec: settings.restSec, transitionSec: settings.transitionSec, ...(logged > 0 ? { state: { ...initialTrainingState(), strengthSessionsLogged: logged } } : {}) },
  );
}

/** The first strength session of a new programme as it will be done, with any easier versions, first-time sets and recent weight. */
export function previewFirstSession(program: Program, profile: Profile, equipment: Equipment, recent?: RecentWeight): SessionPlan | undefined {
  const first = program.sessions.find((s) => s.kind === "strength");
  return first && applyState(first, startingState(profile, equipment, recent), contextFor({ profile, equipment }));
}

/** Weighted exercises in the first weeks of a programme: the ones worth knowing a recent weight for. */
export function weightedExercises(program: Program): Prescription[] {
  const out = new Map<string, Prescription>();
  for (const s of program.sessions) for (const p of s.supersets.flatMap((ss) => ss.items)) if (p.loadKg !== null && !out.has(p.exerciseId)) out.set(p.exerciseId, p);
  return [...out.values()];
}

/** Best estimated 1RM per loaded exercise per session, timed in weeks since the start. */
export function liftObservations(history: SessionRecord[], startedAt: string): LiftObservation[] {
  const start = Date.parse(startedAt);
  const out: LiftObservation[] = [];
  for (const r of history) {
    if (r.kind !== "strength" || r.skipped || r.deload || r.comeback) continue;
    const best = new Map<string, number>();
    for (const s of r.sets) {
      if (s.loadKg === null || s.reps <= 0 || (findExercise(s.exerciseId)?.pattern ?? "core") === "core") continue;
      best.set(s.exerciseId, Math.max(best.get(s.exerciseId) ?? 0, e1RM(s.loadKg, s.reps, s.rir)));
    }
    for (const [exerciseId, e1rmKg] of best) out.push({ exerciseId, week: (r.finishedAt - start) / WEEK_MS, e1rmKg });
  }
  return out;
}

/**
 * Share of planned sessions done, counted from the first session (not from setup) and only
 * once two full weeks have passed, so a late start or the first days don't drag it down.
 * Each stretch is measured against the schedule in force then, so changing days per week
 * changes only what's planned from now on.
 */
export function adherence(core: Pick<Core, "schedule" | "profile" | "startedAt">, history: SessionRecord[], now: number): number | undefined {
  const first = history.find((r) => !r.skipped);
  if (!first) return undefined;
  const weeks = (now - first.startedAt) / WEEK_MS;
  if (weeks < 2) return undefined;
  const planned = plannedBetween(scheduleOf(core), first.startedAt, now);
  if (planned <= 0) return undefined;
  const done = history.filter((r) => !r.skipped && r.finishedAt >= first.startedAt).length;
  return Math.min(1, done / planned);
}

export function userProjection(core: Core, history: SessionRecord[], now: number): Projection {
  const { profile, equipment } = core;
  const program = currentProgram(core);
  const cardioMinutes = program.template.filter((k) => k === "cardio").length * profile.minutesPerSession;
  const a = adherence(core, history, now);
  return project({
    profile,
    weeklyVolume: program.weeklyVolume,
    template: program.template,
    cardioMinutesPerWeek: cardioMinutes,
    weeksIn: weeksSince(core.startedAt, now),
    lifts: liftObservations(history, core.startedAt),
    ...(a !== undefined ? { adherence: a } : {}),
  });
}

export const NOTICE: Record<number, string> = {
  4: "The moves feel smoother and the weights feel lighter. Most early strength is your nervous system learning the lifts.",
  8: "Clear strength gains on every lift. Stairs, carrying kids and getting off the floor feel easier.",
  12: "Clothes may fit differently through the shoulders and legs. People who see you often may notice before the scale does.",
  26: "Most people who keep going see a visible change in shoulders, back and legs. Progress slows a little, which is normal.",
  52: "A noticeably stronger, more muscular version of the person who started, especially upper back, shoulders and legs. Gains keep coming, more slowly.",
};
