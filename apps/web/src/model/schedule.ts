import type { Core } from "./types";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** One stretch of the schedule: `daysPerWeek` was the plan from `from` (epoch ms) until the next entry. */
export interface ScheduleEntry {
  from: number;
  daysPerWeek: number;
}

/**
 * The days-per-week plan over time, oldest first. Setups from before schedule changes were
 * recorded have none: their current schedule is taken to have held since the start, which is
 * right for anyone who never changed it.
 */
export function scheduleOf(core: Pick<Core, "schedule" | "profile" | "startedAt">): ScheduleEntry[] {
  if (core.schedule && core.schedule.length > 0) return core.schedule;
  return [{ from: Date.parse(core.startedAt), daysPerWeek: core.profile.daysPerWeek }];
}

/** The schedule with a change to `daysPerWeek` taking effect at `now`; past entries are untouched. */
export function withScheduleChange(core: Pick<Core, "schedule" | "profile" | "startedAt">, daysPerWeek: number, now: number): ScheduleEntry[] {
  const past = scheduleOf(core).filter((e) => e.from < now);
  const last = past[past.length - 1];
  if (last && last.daysPerWeek === daysPerWeek) return past;
  return [...past, { from: now, daysPerWeek }];
}

/** Days per week planned at moment `t` (the first entry stands in for any time before it). */
export function daysPerWeekAt(schedule: ScheduleEntry[], t: number): number {
  let days = schedule[0]!.daysPerWeek;
  for (const e of schedule) if (e.from <= t) days = e.daysPerWeek;
  return days;
}

/** Sessions planned between two moments, each stretch counted at the schedule then in force. */
export function plannedBetween(schedule: ScheduleEntry[], start: number, end: number): number {
  let total = 0;
  for (let i = 0; i < schedule.length; i++) {
    const from = i === 0 ? -Infinity : schedule[i]!.from;
    const to = i + 1 < schedule.length ? schedule[i + 1]!.from : Infinity;
    const a = Math.max(start, from);
    const b = Math.min(end, to);
    if (b > a) total += ((b - a) / WEEK_MS) * schedule[i]!.daysPerWeek;
  }
  return total;
}
