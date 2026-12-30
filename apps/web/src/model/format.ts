import { displayLoad, formatLoad } from "@repcurve/shared";
import type { Feel, LoadType, Rir, SetLog, Units } from "@repcurve/shared";
import type { CardioActivity, CardioPlan, SessionPlan } from "@repcurve/engine";

/** Short names for choosing an activity. */
export const ACTIVITY_NAME: Record<CardioActivity, string> = {
  walking: "Walk",
  running: "Run",
  cycling: "Bike",
  elliptical: "Elliptical",
  rowing: "Rower",
  stairs: "Stairs",
  jump_rope: "Jump rope",
  marching: "March indoors",
};

/** The activity a cardio session is planned as; plans from before activities were separate were walks or rope. */
export const cardioActivity = (c: CardioPlan): CardioActivity => c.activity ?? (c.mode === "jump_rope" ? "jump_rope" : "walking");

/** What a cardio session is done on or as, e.g. "Treadmill walk", "Bike". */
export function cardioLabel(c: CardioPlan | null | undefined): string {
  if (!c) return "Cardio";
  const activity = cardioActivity(c);
  if (activity === "walking") return c.mode === "treadmill" ? "Treadmill walk" : "Walk or jog";
  if (activity === "running") return c.mode === "treadmill" ? "Treadmill run" : "Run";
  return ACTIVITY_NAME[activity];
}

/**
 * Reps in reserve: how many more good reps were left after a set. 3 or more counts as easy, 1 or 2 is on
 * target, 0 is too much; a set that ended because the form slipped had none left.
 */
export const RESERVE_OPTIONS: { rir: 0 | 1 | 2 | 3; feel: Feel; label: string; hint: string }[] = [
  { rir: 0, feel: "hard", label: "0", hint: "Nothing left, or your form slipped. The next set drops a step" },
  { rir: 1, feel: "right", label: "1", hint: "Hard but clean: right on target" },
  { rir: 2, feel: "right", label: "2", hint: "Hard but clean: right on target" },
  { rir: 3, feel: "easy", label: "3+", hint: "Easy. Do it at the top of the range and you move up sooner" },
];

/** What an answer reads as. A hold has seconds in reserve, 5 for each rep, as holds grow by 5 seconds. */
export function reserveLabel(rir: Rir, loadType: LoadType): string {
  const n = Math.min(rir, 3);
  return `${loadType === "time" ? n * 5 : n}${n === 3 ? "+" : ""}`;
}

/** What a logged set had left, short enough for a table cell; "Form" for one logged when the app still asked about that. */
export function setReserveLabel(s: Pick<SetLog, "feel" | "rir">, loadType: LoadType): string {
  if (s.feel === null) return "–";
  if (s.feel === "form") return "Form";
  return `${reserveLabel(s.rir, loadType)} left`;
}

export function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function loadText(loadKg: number | null, loadType: LoadType, units: Units): string {
  return formatLoad(loadKg, loadType, units);
}

export function loadNumber(loadKg: number, units: Units): string {
  return String(displayLoad(loadKg, units));
}

export function repsUnit(loadType: LoadType): string {
  return loadType === "time" ? "s" : "reps";
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function dayLabel(t: number, now: number): string {
  const d = new Date(t);
  const today = new Date(now);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(today) - startOf(d)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** What's easier today after a break, and for how long. */
export function easeBackText(e: NonNullable<SessionPlan["easeBack"]>): string {
  const fewer = "fewer sets where there were several";
  const what = !e.first
    ? `Weights stay where they are, with ${fewer}.`
    : e.cut > 0
      ? `Weights are about ${Math.round(e.cut * 100)}% lighter where your equipment allows, with ${fewer}.`
      : `Same weights, with ${fewer}.`;
  return `${what} Each exercise is back to normal after ${plural(e.left, "good session")}.`;
}
