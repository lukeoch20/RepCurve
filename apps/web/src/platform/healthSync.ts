/**
 * Apple Health, in the App Store app only and only once turned on in Settings: each finished
 * workout is saved there, and the latest body weight can be read from it. Per device.
 */
import type { SessionRecord } from "../model/types";
import { storageKey } from "./channel";
import { health } from "./native";
import { IS_NATIVE } from "./runtime";

const KEY = storageKey("health");

export function healthOn(): boolean {
  if (!IS_NATIVE) return false;
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

/** Whether this iPhone has Apple Health (and the app's Health plugin is built in). */
export async function healthAvailable(): Promise<boolean> {
  const h = await health();
  if (!h) return false;
  try {
    return (await h.isAvailable()).available;
  } catch {
    return false;
  }
}

/** Turns syncing on (asking for access) or off. Resolves to whether it's on now. */
export async function setHealthOn(on: boolean): Promise<boolean> {
  const h = await health();
  let granted = false;
  if (on && h) {
    try {
      granted = (await h.requestAccess()).granted;
    } catch {
      granted = false;
    }
  }
  try {
    localStorage.setItem(KEY, on && granted ? "on" : "off");
  } catch {
    // per-device convenience only
  }
  return on && granted;
}

type Kind = Parameters<NonNullable<Awaited<ReturnType<typeof health>>>["saveWorkout"]>[0]["kind"];

const CARDIO_KIND: Record<string, Kind> = {
  walking: "walking",
  running: "running",
  cycling: "cycling",
  elliptical: "elliptical",
  rowing: "rowing",
  stairs: "stairs",
  jump_rope: "jumpRope",
  marching: "mixedCardio",
};

/** Saves a finished session to Apple Health when syncing is on. Never throws. */
export async function saveToHealth(r: SessionRecord, kcal: number | null): Promise<void> {
  if (!healthOn() || r.skipped || alreadySaved(r.id)) return;
  const h = await health();
  if (!h) return;
  const kind: Kind = r.kind === "strength" ? "strength" : CARDIO_KIND[r.plan.cardio?.activity ?? "walking"] ?? "mixedCardio";
  // Health wants the time actually trained: from the start, minus pauses.
  const end = r.finishedAt;
  const start = Math.max(r.startedAt, end - Math.max(1, r.activeMinutes) * 60_000);
  try {
    await h.saveWorkout({ kind, start, end, kcal: kcal !== null && kcal > 0 ? Math.round(kcal) : null });
    markSaved(r.id);
  } catch {
    // Health is a nicety; the workout is saved in RepCurve either way
  }
}

/** The most recent body weight in Apple Health, in kg, or null. */
export async function healthBodyWeightKg(): Promise<number | null> {
  const h = await health();
  if (!h) return null;
  try {
    return (await h.latestBodyWeight()).kg;
  } catch {
    return null;
  }
}

const SAVED = storageKey("health-saved");

/** The finished screen can show twice (a reload): each session goes to Health once. */
function alreadySaved(id: string): boolean {
  try {
    return (JSON.parse(localStorage.getItem(SAVED) ?? "[]") as string[]).includes(id);
  } catch {
    return false;
  }
}

function markSaved(id: string): void {
  try {
    const ids = (JSON.parse(localStorage.getItem(SAVED) ?? "[]") as string[]).slice(-49);
    localStorage.setItem(SAVED, JSON.stringify([...ids, id]));
  } catch {
    // per-device convenience only
  }
}
