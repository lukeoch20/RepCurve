import { displayLoad, formatLoad } from "@repcurve/shared";
import type { LoadType, Rir, Units } from "@repcurve/shared";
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

/** What a cardio session is done on or as, e.g. "Treadmill walk", "Bike". */
export function cardioLabel(c: CardioPlan | null | undefined): string {
  if (!c) return "Cardio";
  const activity = c.activity ?? (c.mode === "jump_rope" ? "jump_rope" : "walking");
  if (activity === "walking") return c.mode === "treadmill" ? "Treadmill walk" : "Walk or jog";
  if (activity === "running") return c.mode === "treadmill" ? "Treadmill run" : "Run";
  return ACTIVITY_NAME[activity];
}

export const EFFORT_OPTIONS: { rir: Rir; label: string; hint: string }[] = [
  { rir: 4, label: "Easy", hint: "4 or more reps left" },
  { rir: 3, label: "3 left", hint: "Could do 3 more" },
  { rir: 2, label: "2 left", hint: "Could do 2 more" },
  { rir: 1, label: "1 left", hint: "Maybe 1 more" },
  { rir: 0, label: "Max", hint: "Nothing left" },
];

export function effortLabel(rir: Rir): string {
  return EFFORT_OPTIONS.find((o) => o.rir === rir)?.label ?? `${rir} left`;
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

/** What follows an easier session after a long break. */
export function easeBackLeft(e: NonNullable<SessionPlan["easeBack"]>): string {
  const after = e.left - 1;
  const then = e.retest ? "a benchmark set then finds your working weights again" : "then the weights build again from what you lift";
  if (after === 0) return `This is the last easier session: ${then}.`;
  return `${after} more easier session${after === 1 ? "" : "s"} after this one: ${then}.`;
}
