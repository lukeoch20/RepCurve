import type { Prescription, SessionPlan } from "@repcurve/engine";

/** "2 × 10", "2 × 10/side", "2 × 30 s": how much of an exercise, as the lineup shows it. */
export function dose(p: Prescription): string {
  return `${p.sets} × ${amount(p)}`;
}

const amount = (p: Prescription): string => `${p.targetReps}${p.loadType === "time" ? " s" : ""}${p.unilateral ? "/side" : ""}`;

const WORDS = ["zero", "one", "two", "three", "four", "five", "six"];
const count = (n: number, one: string): string => `${WORDS[n] ?? n} ${one}${n === 1 ? "" : "s"}`;

/** What the lineup's numbers and labels mean, with examples taken from this workout. Only what it uses. */
export function doseGuide(plan: SessionPlan): string[] {
  // The finisher's line spells out its units and leaves out sides, so it's only an example when nothing else is.
  const items = plan.supersets.flatMap((s) => s.items);
  const all = [...items, ...(plan.finisher ? [{ ...plan.finisher, unilateral: false }] : [])];
  const reps = all.filter((p) => p.loadType !== "time");
  const holds = all.filter((p) => p.loadType === "time");
  const lines: string[] = [];

  const rep = reps.find((p) => !p.unilateral) ?? reps[0];
  if (rep) {
    lines.push(`${rep.sets} × ${rep.targetReps} means ${count(rep.sets, "set")} of ${rep.targetReps} reps.`);
    lines.push("A rep is one full movement. A set is a group of reps.");
  }
  const pair = plan.supersets.find((s) => s.items.length > 1);
  if (pair) {
    const marks = pair.items.map((_, i) => `${pair.label}${i + 1}`);
    lines.push(`${marks.slice(0, -1).join(", ")} and ${marks.at(-1)} are ${marks.length === 2 ? "a pair" : "a group"}. Do one set of each in the order shown.`);
  }
  if (items.some((p) => p.loadType === "dumbbell_pair" && p.loadKg !== null)) lines.push('"Each" means the weight of one dumbbell.');
  const side = items.find((p) => p.unilateral);
  if (side) lines.push(`${amount(side)} means ${side.targetReps} ${side.loadType === "time" ? "seconds" : "reps"} on each side.`);
  const hold = holds.find((p) => !p.unilateral) ?? holds[0];
  if (hold) lines.push(`${hold.sets} × ${hold.targetReps} s means ${count(hold.sets, `${hold.targetReps}-second hold`)}.`);
  return lines;
}
