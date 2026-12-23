import { describe, expect, it } from "vitest";
import { nextAlert } from "./alerts";
import type { ActiveSession } from "./types";

const base = { pausedAt: null, timer: null, cardio: null, plan: { cardio: null } } as unknown as ActiveSession;
const now = 1_000_000;

describe("session alerts for the locked phone", () => {
  it("say when a rest or a switch ends, and what comes next", () => {
    const rest = nextAlert({ ...base, timer: { kind: "rest", endsAt: now + 60_000, durationSec: 90, next: "A1 Push-up · set 2 of 3" } } as ActiveSession, now);
    expect(rest).toMatchObject({ at: now + 60_000, startedAt: now - 30_000, kind: "rest", title: "Rest over", body: "Up next: A1 Push-up · set 2 of 3" });
    const sw = nextAlert({ ...base, timer: { kind: "transition", endsAt: now + 10_000, durationSec: 20, next: "A2 Goblet squat" } } as ActiveSession, now);
    expect(sw).toMatchObject({ kind: "switch", title: "Switch now" });
  });

  it("are off while paused, with nothing running, or once the time has passed", () => {
    const timer = { kind: "rest", endsAt: now + 60_000, durationSec: 90, next: "x" };
    expect(nextAlert({ ...base, timer, pausedAt: now } as ActiveSession, now)).toBeNull();
    expect(nextAlert(base, now)).toBeNull();
    expect(nextAlert(null, now)).toBeNull();
    expect(nextAlert({ ...base, timer: { ...timer, endsAt: now - 1 } } as ActiveSession, now)).toBeNull();
  });

  it("announce the next cardio segment, and the end of the last", () => {
    const plan = { cardio: { segments: [{ minutes: 2, intent: "warmup", effort: 3 }, { minutes: 16, intent: "steady", effort: 5 }] } };
    const cardio = (i: number) => ({ segmentIndex: i, segmentEndsAt: now + 30_000, remainingMs: 0, started: true, finished: false });
    expect(nextAlert({ ...base, plan, cardio: cardio(0) } as unknown as ActiveSession, now)).toMatchObject({ kind: "cardio", title: "Steady now", body: "Steady · effort 5/10 for 16 min", startedAt: now + 30_000 - 120_000 });
    expect(nextAlert({ ...base, plan, cardio: cardio(1) } as unknown as ActiveSession, now)).toMatchObject({ title: "Cardio done" });
  });
});
