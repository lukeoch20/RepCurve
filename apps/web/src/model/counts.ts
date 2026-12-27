import { findExercise } from "@repcurve/exercises";
import { prescriptionsOf } from "@repcurve/engine";
import type { LoggedSet, SessionRecord } from "./types";

/**
 * How the plan is working out for this person, counted from their own log on this device. Nothing is
 * sent: they can save or share the text themselves, and it has no name, age, weight or dates in it.
 */
export interface Counts {
  strength: number;
  cardio: number;
  /** Exercises that got a stand-in because the lightest weight was too heavy, each counted once. */
  tooHeavy: number;
  /** Times the weight came down within a session after a tough set. */
  dropped: number;
  /** Steps up in weight, and the ones that went back down the next time. */
  increases: number;
  failedIncreases: number;
  /** Sets that hurt, by exercise id. */
  pain: Record<string, number>;
  /** "Still sore" answers, and how many were "very". */
  soreAsked: number;
  verySore: number;
}

/** A set that felt too hard, lost its form or came in under its range. */
const tough = (s: LoggedSet, lowest: number | undefined): boolean => s.feel === "hard" || s.feel === "form" || (lowest !== undefined && s.reps < lowest);

export function countsFrom(history: SessionRecord[]): Counts {
  const out: Counts = { strength: 0, cardio: 0, tooHeavy: 0, dropped: 0, increases: 0, failedIncreases: 0, pain: {}, soreAsked: 0, verySore: 0 };
  const standIns = new Set<string>();
  /** Exercises whose weight went up last time. */
  const raised = new Set<string>();
  for (const r of history) {
    if (r.skipped) continue;
    if (r.kind === "cardio") {
      out.cardio++;
      continue;
    }
    out.strength++;
    if (r.soreness) {
      out.soreAsked++;
      if (r.soreness.some((s) => s.level === "very")) out.verySore++;
    }
    // Older records can be missing their plan.
    const items = r.plan.supersets ? prescriptionsOf(r.plan) : [];
    for (const p of items) if (p.insteadOf?.why === "too_heavy") standIns.add(p.insteadOf.id);
    const lowest = new Map(items.map((p) => [p.exerciseId, p.repRange?.[0]]));
    const before = new Map<string, LoggedSet>();
    for (const s of [...r.sets].sort((a, b) => a.setIndex - b.setIndex)) {
      if (s.painFlag) out.pain[s.exerciseId] = (out.pain[s.exerciseId] ?? 0) + 1;
      const prev = before.get(s.exerciseId);
      if (prev && prev.loadKg !== null && s.loadKg !== null && s.loadKg < prev.loadKg && tough(prev, lowest.get(s.exerciseId))) out.dropped++;
      before.set(s.exerciseId, s);
    }
    for (const c of r.changes) {
      if (raised.has(c.exerciseId) && c.action !== "skipped") {
        if (c.action === "load_down") out.failedIncreases++;
        raised.delete(c.exerciseId);
      }
      if (c.action === "load_up") {
        out.increases++;
        raised.add(c.exerciseId);
      }
    }
  }
  out.tooHeavy = standIns.size;
  return out;
}

/** The counts as plain lines, for the screen and for sharing. */
export function countLines(c: Counts): string[] {
  const pain = Object.entries(c.pain).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${findExercise(id)?.name ?? id} ${n}`);
  return [
    `Strength sessions: ${c.strength}`,
    `Cardio sessions: ${c.cardio}`,
    `Came back for a second session: ${c.strength + c.cardio >= 2 ? "yes" : "not yet"}`,
    `Exercises swapped because the lightest weight was too heavy: ${c.tooHeavy}`,
    `Times the weight came down mid-session: ${c.dropped}`,
    `Weight increases: ${c.increases}, of which went back down next time: ${c.failedIncreases}`,
    `Sets that hurt: ${pain.length > 0 ? pain.join(", ") : "none"}`,
    `Very sore before a session: ${c.verySore} of ${c.soreAsked} times asked`,
  ];
}
