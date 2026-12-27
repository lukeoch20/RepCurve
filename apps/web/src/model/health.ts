import { COMEBACK_DAYS, gentleCardio } from "@repcurve/engine";
import type { Injury } from "@repcurve/shared";
import { rescheduled } from "./plan";
import type { AwayAnswer, Core, HealthAnswers, HealthCheck, SessionRecord } from "./types";

/**
 * When training waits: health questions for people starting out at 65 or over, and what kept someone
 * away for two weeks or more. The wording is ours and hasn't been checked by a clinician yet. [verify]
 */

const DAY_MS = 86_400_000;

/** Whether to ask the health questions before training starts. */
export const asksHealth = (core: Pick<Core, "profile" | "health">): boolean => gentleCardio(core.profile) && core.health === undefined;

/** Whether the health questions were put off: strength goes ahead, intervals don't. */
export const healthPending = (core: Pick<Core, "profile" | "health">): boolean => gentleCardio(core.profile) && core.health?.answers === undefined;

const anyYes = (a: HealthAnswers): boolean => a.condition || a.symptoms || a.limited;

/** Why there's no training for now, or null. */
export function holdReason(core: Pick<Core, "health" | "away">): "symptoms" | "health" | "away" | null {
  const h = core.health;
  if (h?.answers && anyYes(h.answers) && h.clearedAt === undefined) return h.answers.symptoms ? "symptoms" : "health";
  return core.away?.reason === "medical" && core.away.cleared !== true ? "away" : null;
}

const lastDone = (history: SessionRecord[], strengthOnly: boolean): number | undefined => {
  const times = history.filter((r) => !r.skipped && (!strengthOnly || r.kind === "strength")).map((r) => r.finishedAt);
  return times.length > 0 ? Math.max(...times) : undefined;
};

/** The answer for the break someone is coming back from, while it lasts. */
export function currentAway(core: Pick<Core, "away">, history: SessionRecord[], now: number): AwayAnswer | undefined {
  const a = core.away;
  if (!a) return undefined;
  const last = lastDone(history, true);
  if (last !== undefined && last >= a.at) return undefined;
  // Waiting for a doctor's go-ahead has no end date; any other answer is for the days around it.
  return holdReason({ away: a }) === "away" || now - a.at < COMEBACK_DAYS * DAY_MS ? a : undefined;
}

/** Whether to ask what kept them away before today's session: two weeks or more without one like it. */
export function asksAway(core: Pick<Core, "away">, history: SessionRecord[], kind: SessionRecord["kind"], now: number): boolean {
  const last = lastDone(history, kind === "strength");
  return last !== undefined && now - last >= COMEBACK_DAYS * DAY_MS && currentAway(core, history, now) === undefined;
}

/** Save the health answers, or that they were put off. */
export const answerHealth = (core: Core, answers: HealthAnswers | null, now: number): Core => ({ ...core, health: { at: now, ...(answers ? { answers } : {}) } });

/** Ask the health questions again. */
export function askHealthAgain(core: Core): Core {
  const { health: _, ...rest } = core;
  return rest;
}

/** Save what kept them away. Areas affected join the injuries in their setup, so exercises that load them are left out. */
export function answerAway(core: Core, answer: Omit<AwayAnswer, "at">, areas: Injury[], now: number): Core {
  const injuries = [...new Set([...core.profile.injuries, ...areas])];
  const next = injuries.length > core.profile.injuries.length ? rescheduled(core, { ...core.profile, injuries }, core.equipment, now) : core;
  return { ...next, away: { at: now, ...answer } };
}

/** They've been cleared to train: whatever was holding it is lifted. */
export function clearedToTrain(core: Core, now: number): Core {
  const hold = holdReason(core);
  if (hold === "away") return { ...core, away: { ...core.away!, cleared: true, at: now } };
  return hold ? { ...core, health: { ...core.health!, clearedAt: now } } : core;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Health answers from storage. Ones that can't be read are asked again. */
export function migrateHealth(x: unknown): HealthCheck | undefined {
  if (!isObj(x) || !isNum(x["at"])) return undefined;
  if (x["answers"] === undefined) return { at: x["at"] };
  const a = x["answers"];
  if (!isObj(a) || !(["condition", "symptoms", "limited"] as const).every((k) => typeof a[k] === "boolean")) return undefined;
  return {
    at: x["at"],
    answers: { condition: a["condition"] === true, symptoms: a["symptoms"] === true, limited: a["limited"] === true },
    ...(isNum(x["clearedAt"]) ? { clearedAt: x["clearedAt"] } : {}),
  };
}

export function migrateAway(x: unknown): AwayAnswer | undefined {
  if (!isObj(x) || !isNum(x["at"])) return undefined;
  if (x["reason"] === "busy") return { at: x["at"], reason: "busy" };
  return x["reason"] === "medical" ? { at: x["at"], reason: "medical", cleared: x["cleared"] === true } : undefined;
}
