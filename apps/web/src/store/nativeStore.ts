/**
 * Saved data in the iPhone app: plain JSON files in the app's own Library folder, outside the
 * web view. iOS can clear a web view's IndexedDB under storage pressure; files in Library are
 * kept, included in device backups and removed only with the app.
 *
 * Layout under `root`:
 *   data/core.json, data/active.json   the profile and the workout under way
 *   data/shard-NN.json                 sessions, spread over SHARDS files by id, so saving one
 *                                      session rewrites a small file, not the whole history
 *
 * Each file is written to `name.tmp` first and then moved into place, so a crash mid-write
 * leaves the old or the new version, never half of one. A restore writes a complete `next/`
 * folder, marks it complete, then swaps it in; load finishes or undoes an interrupted swap.
 *
 * A change to several files at once (finishing a workout: the training state, the finished session
 * and no workout under way) is written whole to data/changes.json before any of them, and load
 * finishes it if the app died part way. So a workout never counts twice, and never goes missing.
 *
 * Body weight read from Apple Health is never in any of these files, since iPhone backups include
 * them: it's in a folder iOS leaves out of backups (see model/healthWeight.ts).
 *
 * A file that can't be read is never written over: it's kept beside `data` as `damaged-<name>`
 * (the latest one of each name) until a reset, and load says what is missing.
 */
import type { ActiveSession, AppData, Core, SessionRecord } from "../model/types";
import { EMPTY_DATA } from "../model/types";
import { withHealthWeight, withoutHealthWeight } from "../model/healthWeight";
import { migrateWeights } from "../model/migrate";
import { Writer, type Damage, type Persistence } from "./persistence";

/** The file operations this needs, so tests can run it against memory. Paths use "/". */
export interface Fs {
  /** The file's text, or null when it doesn't exist. Rejects when it's there but can't be opened. */
  read(path: string): Promise<string | null>;
  /** Writes a file, creating parent folders. */
  write(path: string, text: string): Promise<void>;
  /** Moves a file or folder; the destination must not exist. */
  rename(from: string, to: string): Promise<void>;
  /** Removes a file or a folder with everything in it; nothing happens when it's missing. */
  remove(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
}

export const SHARDS = 32;

/** Which shard file holds a session: a stable hash of its id. */
export function shardOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return Math.abs(h) % SHARDS;
}

const shardName = (n: number) => `shard-${String(n).padStart(2, "0")}.json`;
const plain = <T,>(x: T): string => JSON.stringify(x);

/** File texts by name, or null for a file to remove. */
type Changes = Map<string, string | null>;
const CHANGES = "changes.json";
const HEALTH_WEIGHT = "health-weight.json";

/** Removes a file and any `.tmp` beside it, that first: on its own it would be read as the file. */
async function removeFile(fs: Fs, path: string): Promise<void> {
  await fs.remove(`${path}.tmp`);
  await fs.remove(path);
}

/** Writes `path` so that it's either the old or the new text, even if the app dies mid-way. */
async function writeAtomic(fs: Fs, path: string, text: string): Promise<void> {
  await fs.write(`${path}.tmp`, text);
  await fs.remove(path);
  await fs.rename(`${path}.tmp`, path);
}

type Found<T> =
  | { state: "ok"; value: T }
  | { state: "missing" }
  /** Opened, but not usable data. */
  | { state: "damaged"; text: string }
  /** There, but it wouldn't open, which may pass. */
  | { state: "unopened" };

const isObject = (x: unknown): x is object => typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * A file's contents, falling back to the `.tmp` left when the app died between remove and rename,
 * or when the file itself can't be used.
 */
async function readFile<T>(fs: Fs, path: string, valid: (x: unknown) => boolean): Promise<Found<T>> {
  let worst: Found<T> = { state: "missing" };
  for (const p of [path, `${path}.tmp`]) {
    let text: string | null;
    try {
      text = await fs.read(p);
    } catch {
      if (worst.state === "missing") worst = { state: "unopened" };
      continue;
    }
    if (text === null) continue;
    try {
      const value: unknown = JSON.parse(text);
      if (valid(value)) return { state: "ok", value: value as T };
    } catch {
      // not JSON
    }
    if (worst.state === "missing") worst = { state: "damaged", text };
  }
  return worst;
}

/** Finish a restore that was swapped in part way, or drop one that never finished writing. */
async function settle(fs: Fs, root: string): Promise<void> {
  const data = `${root}/data`;
  const next = `${root}/next`;
  const old = `${root}/old`;
  if (!(await fs.exists(data))) {
    if (await fs.exists(`${next}/complete`)) await fs.rename(next, data);
    else if (await fs.exists(old)) await fs.rename(old, data);
  }
  await fs.remove(old);
  if (await fs.exists(next)) await fs.remove(next);
}

async function writeAll(fs: Fs, dir: string, data: AppData): Promise<void> {
  if (data.core) await fs.write(`${dir}/core.json`, plain(withoutHealthWeight(data.core)));
  if (data.active) await fs.write(`${dir}/active.json`, plain(data.active));
  const shards = new Map<number, SessionRecord[]>();
  for (const r of data.history) shards.set(shardOf(r.id), [...(shards.get(shardOf(r.id)) ?? []), r]);
  for (const [n, records] of shards) await fs.write(`${dir}/${shardName(n)}`, plain(records));
}

/**
 * @param legacy The data the app saved before it moved to files (IndexedDB), read once on the
 *   first launch that finds no files, and copied over. The old copy is left where it is.
 * @param notBackedUp Files in a folder that iPhone backups leave out, for the weight from Apple Health.
 */
export function nativePersistence(fs: Fs, root: string, legacy?: () => Promise<AppData | null>, notBackedUp?: Fs): Persistence {
  let report: (m: string | null) => void = () => {};
  const writer = new Writer((m) => report(m));
  const data = `${root}/data`;
  /** Sessions by shard, as last loaded or saved, so a shard can be rewritten whole. */
  let shards = new Map<number, Map<string, SessionRecord>>();

  /** Files in `data` that couldn't be read, by name: moved aside before anything is written there. */
  const unread = new Set<string>();

  const setAside = async (name: string, from = data): Promise<void> => {
    if (!unread.has(name)) return;
    const kept = `${root}/damaged-${name}`;
    const file = (await fs.exists(`${from}/${name}`)) ? `${from}/${name}` : `${from}/${name}.tmp`;
    if (await fs.exists(file)) {
      await fs.remove(kept);
      await fs.rename(file, kept);
    }
    unread.delete(name);
  };
  const save = async (name: string, text: string | null): Promise<void> => {
    await setAside(name);
    if (text !== null) return writeAtomic(fs, `${data}/${name}`, text);
    await removeFile(fs, `${data}/${name}`);
  };

  /** Changes not in the files yet, each the latest text for its file. */
  let waiting: Changes = new Map();
  /** changes.json is on disk, so it has to be brought up to date before any file moves past it. */
  let noted = false;

  /** Writes everything waiting: all of it, or (if the app dies part way) finished by the next load. */
  const commit = async (): Promise<void> => {
    // Everything saved in the same step belongs together, so wait for the step to end.
    await Promise.resolve();
    const now = waiting;
    if (now.size === 0) return;
    waiting = new Map();
    try {
      if (now.size > 1 || noted) {
        noted = true;
        await writeAtomic(fs, `${data}/${CHANGES}`, plain(Object.fromEntries(now)));
      }
      for (const [name, text] of now) await save(name, text);
      if (noted) {
        await removeFile(fs, `${data}/${CHANGES}`);
        noted = false;
      }
    } catch (e) {
      // Tried again later, except where something newer is waiting by then.
      waiting = new Map([...now, ...waiting]);
      throw e;
    }
  };
  const change = (name: string, text: string | null): void => {
    waiting.set(name, text);
    writer.schedule("data", commit);
  };

  /** Finish a change to several files that the app died in the middle of. */
  const finishChanges = async (): Promise<void> => {
    const f = await readFile<Record<string, string | null>>(fs, `${data}/${CHANGES}`, isObject);
    noted = f.state !== "missing";
    if (f.state === "unopened") return;
    // Not readable: the app died writing it, before any other file was touched.
    if (f.state === "ok") for (const [name, text] of Object.entries(f.value)) await save(name, text);
    await removeFile(fs, `${data}/${CHANGES}`);
    noted = false;
  };

  /** The weight from Apple Health as last written, so it's only written when it changes. Undefined until known. */
  let weight: string | null | undefined;
  const saveWeight = async (core: Core | null): Promise<void> => {
    const text = core?.healthWeight ? plain({ kg: core.profile.bodyweightKg, ...(core.healthWeight.log ? { log: core.healthWeight.log } : {}) }) : null;
    if (!notBackedUp || text === weight) return;
    if (text === null) await notBackedUp.remove(`${root}/${HEALTH_WEIGHT}`);
    else await notBackedUp.write(`${root}/${HEALTH_WEIGHT}`, text);
    weight = text;
  };
  const readWeight = async (core: Core): Promise<Core> => {
    if (!notBackedUp) return core;
    const f = await readFile<{ kg: number; log?: unknown }>(notBackedUp, `${root}/${HEALTH_WEIGHT}`, isObject);
    if (f.state === "missing") weight = null;
    if (f.state !== "ok") return core;
    weight = plain(f.value);
    return withHealthWeight(core, f.value.kg, migrateWeights(f.value.log));
  };

  const replaceAll = async (next: AppData, firstLaunch = false): Promise<void> => {
    await writer.flush();
    const dir = `${root}/next`;
    await fs.remove(dir);
    await writeAll(fs, dir, next);
    await fs.write(`${dir}/complete`, "1");
    // The swap: until `data` is back in place, load() restores whichever copy is complete.
    if (await fs.exists(data)) await fs.rename(data, `${root}/old`);
    await fs.rename(dir, data);
    if (next.core || next.history.length > 0) {
      // Best effort: the new data is already in place.
      for (const name of [...unread]) await setAside(name, `${root}/old`).catch(() => {});
    } else if (!firstLaunch) {
      // A reset deletes everything, kept damaged files included.
      for (const name of ["core.json", "active.json", ...Array.from({ length: SHARDS }, (_, n) => shardName(n))]) await fs.remove(`${root}/damaged-${name}`);
    }
    unread.clear();
    // Anything still waiting was a change to the data just replaced.
    waiting = new Map();
    noted = false;
    await fs.remove(`${root}/old`);
    await fs.remove(`${data}/complete`);
    await saveWeight(next.core);
    shards = new Map();
    for (const r of next.history) {
      const n = shardOf(r.id);
      shards.set(n, (shards.get(n) ?? new Map()).set(r.id, r));
    }
  };

  return {
    kind: "device",
    warning: null,
    async load() {
      await settle(fs, root);
      if (!(await fs.exists(data))) {
        const old = legacy ? await legacy().catch(() => null) : null;
        const start = old && (old.core || old.history.length > 0) ? old : EMPTY_DATA;
        await replaceAll(start, true);
        return start;
      }
      unread.clear();
      await finishChanges();
      const damage: Damage = {};
      const read = async <T,>(name: string, valid: (x: unknown) => boolean): Promise<Found<T>> => {
        const f = await readFile<T>(fs, `${data}/${name}`, valid);
        if (f.state === "damaged" || f.state === "unopened") unread.add(name);
        return f;
      };
      // Moved aside straight away, so it's reported once. A file that wouldn't open is left for the
      // next launch to try, and the setup's file until the person decides what to do.
      const report = async (name: string, f: Found<unknown>) => {
        if (f.state === "damaged") await setAside(name).catch(() => {});
        return f.state === "damaged" || f.state === "unopened";
      };

      const c = await read<Core>("core.json", isObject);
      if (c.state === "damaged") damage.core = { text: c.text };
      else if (c.state === "unopened") damage.core = { text: null };
      const a = await read<ActiveSession>("active.json", isObject);
      if (await report("active.json", a)) damage.active = true;
      shards = new Map();
      const history: SessionRecord[] = [];
      for (let n = 0; n < SHARDS; n++) {
        const f = await read<SessionRecord[]>(shardName(n), Array.isArray);
        if (await report(shardName(n), f)) damage.sessions = true;
        const m = new Map<string, SessionRecord>();
        for (const r of f.state === "ok" ? f.value : []) {
          if (!isObject(r)) continue;
          m.set(r.id, r);
          history.push(r);
        }
        if (m.size > 0) shards.set(n, m);
      }
      return {
        core: c.state === "ok" ? await readWeight(c.value) : null,
        active: a.state === "ok" ? a.value : null,
        history: history.sort((x, y) => x.index - y.index || x.finishedAt - y.finishedAt),
        ...(damage.core || damage.active || damage.sessions ? { damage } : {}),
      };
    },
    saveCore(core) {
      change("core.json", core ? plain(withoutHealthWeight(core)) : null);
      writer.schedule("weight", () => saveWeight(core));
    },
    saveActive(active) {
      change("active.json", active ? plain(active) : null);
    },
    saveRecord(record) {
      const n = shardOf(record.id);
      shards.set(n, (shards.get(n) ?? new Map()).set(record.id, JSON.parse(plain(record)) as SessionRecord));
      change(shardName(n), plain([...shards.get(n)!.values()]));
    },
    replaceAll: (next) => replaceAll(next),
    flush: () => writer.flush(),
    onError(fn) {
      report = fn;
    },
    onConflict() {},
    // One copy of the app runs on a phone, so nothing else changes these files.
    changedElsewhere: async () => false,
  };
}

/**
 * The app's Library folder through Capacitor's Filesystem plugin, or with `backedUp` false a folder
 * in it that iPhone and iCloud backups leave out.
 */
export async function capacitorFs(backedUp = true): Promise<Fs> {
  const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
  const directory = backedUp ? Directory.Library : Directory.LibraryNoCloud;
  const exists = async (path: string) => {
    try {
      await Filesystem.stat({ path, directory });
      return true;
    } catch {
      return false;
    }
  };
  return {
    async read(path) {
      try {
        const r = await Filesystem.readFile({ path, directory, encoding: Encoding.UTF8 });
        return typeof r.data === "string" ? r.data : await r.data.text();
      } catch (e) {
        // Missing, unless iOS says the file is there: then it couldn't be opened, which isn't the same.
        if ((e as { code?: unknown } | null)?.code !== "OS-PLUG-FILE-0008" && (await exists(path))) throw e;
        return null;
      }
    },
    async write(path, text) {
      await Filesystem.writeFile({ path, data: text, directory, encoding: Encoding.UTF8, recursive: true });
    },
    async rename(from, to) {
      await Filesystem.rename({ from, to, directory, toDirectory: directory });
    },
    async remove(path) {
      try {
        const s = await Filesystem.stat({ path, directory });
        if (s.type === "directory") await Filesystem.rmdir({ path, directory, recursive: true });
        else await Filesystem.deleteFile({ path, directory });
      } catch {
        // already gone
      }
    },
    exists,
  };
}
