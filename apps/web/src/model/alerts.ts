import type { ActiveSession } from "./types";

const INTENT: Record<string, string> = { warmup: "Warm-up", easy: "Easy", steady: "Steady", hard: "Hard", cooldown: "Cool-down" };

/**
 * The next moment a running session needs the person's attention while the phone may be locked:
 * the end of a rest or a switch, or the end of a cardio segment. Null while paused, with no timer
 * running, or when it has already passed. The App Store app turns this into a notification and
 * a Lock Screen countdown.
 */
export interface SessionAlert {
  at: number;
  /** When the countdown began, for the Lock Screen progress bar. */
  startedAt: number;
  kind: "rest" | "switch" | "cardio";
  title: string;
  body: string;
}

export function nextAlert(active: ActiveSession | null, now: number): SessionAlert | null {
  if (!active || active.pausedAt !== null) return null;
  const t = active.timer;
  if (t && t.endsAt > now) {
    const sw = t.kind === "transition";
    return {
      at: t.endsAt,
      startedAt: t.endsAt - t.durationSec * 1000,
      kind: sw ? "switch" : "rest",
      title: sw ? "Switch now" : "Rest over",
      body: `Up next: ${t.next}`,
    };
  }
  const c = active.cardio;
  const plan = active.plan.cardio;
  if (c && plan && c.started && !c.finished && c.segmentEndsAt !== null && c.segmentEndsAt > now) {
    const seg = plan.segments[c.segmentIndex];
    const next = plan.segments[c.segmentIndex + 1];
    return {
      at: c.segmentEndsAt,
      startedAt: c.segmentEndsAt - (seg ? seg.minutes * 60_000 : c.remainingMs),
      kind: "cardio",
      title: next ? `${INTENT[next.intent] ?? "Next"} now` : "Cardio done",
      body: next ? `${INTENT[next.intent] ?? "Next part"} · effort ${next.effort}/10 for ${next.minutes} min` : "That's the last part. Nice work.",
    };
  }
  return null;
}
