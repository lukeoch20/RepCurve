import { withoutHealthWeight } from "./healthWeight";
import { coreProblem, migrateData } from "./migrate";
import type { AppData } from "./types";

export const BACKUP_FORMAT = "repcurve-backup";
export const BACKUP_VERSION = 1;

export function exportBackup(data: AppData, now: number): string {
  // A backup file can end up in iCloud, so it has the typed weight rather than one from Apple Health.
  const core = data.core && withoutHealthWeight(data.core);
  return JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date(now).toISOString(), ...data, core }, null, 1);
}

/**
 * Read a backup the person picked or pasted. Values the app can't plan with are repaired (see
 * migrate); a backup is refused, with what's wrong, only when restoring it would lose or invent
 * something that matters: the person's body details, their equipment or their sessions.
 */
export function parseBackup(text: string): { ok: true; data: AppData } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "That isn't a RepCurve backup: it isn't valid JSON." };
  }
  const o = raw as { format?: unknown; version?: unknown; core?: unknown; history?: unknown } | null;
  if (!o || typeof o !== "object" || Array.isArray(o) || o.format !== BACKUP_FORMAT) return { ok: false, error: "That isn't a RepCurve backup file." };
  if (typeof o.version === "number" && o.version > BACKUP_VERSION) {
    return { ok: false, error: "This backup is from a newer version of RepCurve. Update the app, then restore it." };
  }
  if (o.core !== null && o.core !== undefined) {
    const problem = coreProblem(o.core);
    if (problem === "profile") return { ok: false, error: "This backup's profile is damaged (sex, age, height or weight can't be read), so it can't be restored." };
    if (problem === "equipment") return { ok: false, error: "This backup's equipment list is damaged, so it can't be restored." };
  }
  // Restoring replaces every session, so a history that can't be read is refused rather than emptied.
  if (o.history !== undefined && o.history !== null && !Array.isArray(o.history)) {
    return { ok: false, error: "This backup's session history is damaged, so it can't be restored." };
  }
  const data = migrateData(o);
  const given = Array.isArray(o.history) ? o.history.length : 0;
  if (given > 0 && data.history.length === 0) return { ok: false, error: "None of the sessions in this backup could be read." };
  return { ok: true, data };
}

/** What a backup holds, and what restoring it would change here, for the confirm step. */
export interface BackupPreview {
  /** Plain lines describing the backup. */
  lines: string[];
  /** Sessions here that the backup doesn't have: replaced by the restore (kept for undo). */
  onlyHere: number;
  /** Sessions in both, by id. */
  inBoth: number;
  /** The backup is the same as what's here: restoring would change nothing. */
  same: boolean;
}

const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function previewBackup(incoming: AppData, current: AppData | null): BackupPreview {
  const lines: string[] = [];
  const done = incoming.history.filter((r) => !r.skipped);
  if (done.length === 0) lines.push("No sessions logged yet.");
  else {
    const first = Math.min(...done.map((r) => r.finishedAt));
    const last = Math.max(...done.map((r) => r.finishedAt));
    lines.push(`${done.length} session${done.length === 1 ? "" : "s"}, ${day(first)} to ${day(last)}.`);
  }
  const c = incoming.core;
  if (c) {
    const p = c.profile;
    lines.push(`${p.daysPerWeek} days × ${p.minutesPerSession} min a week, body in ${p.units === "lb" ? "pounds" : "kilograms"}.`);
    const d = c.equipment.dumbbells;
    lines.push(d.kind === "none" ? "No dumbbells." : d.kind === "fixed" ? `Dumbbells: ${d.weights.join(", ")} ${d.unit}.` : `Adjustable dumbbells: ${d.min}–${d.max} ${d.unit}.`);
    lines.push(`Next up: session ${c.nextIndex + 1}.`);
  }
  if (incoming.active) lines.push("Includes a workout that was under way.");

  const here = new Set((current?.history ?? []).map((r) => r.id));
  const there = new Set(incoming.history.map((r) => r.id));
  const inBoth = [...there].filter((id) => here.has(id)).length;
  const onlyHere = [...here].filter((id) => !there.has(id)).length;
  // Compared as restoring would leave them: both through migration, keys in a fixed order.
  const norm = (d: AppData) => stable(migrateData(JSON.parse(JSON.stringify({ ...d, active: null }))));
  const same = !!current?.core && norm(current) === norm(incoming);
  return { lines, onlyHere, inBoth, same };
}

/** JSON with object keys sorted, so equal data gives equal text. */
export function stable(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(stable).join(",")}]`;
  if (x && typeof x === "object") {
    return `{${Object.keys(x).sort().filter((k) => (x as Record<string, unknown>)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable((x as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(x);
}
