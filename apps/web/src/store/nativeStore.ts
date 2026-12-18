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
 */
import type { ActiveSession, AppData, Core, SessionRecord } from "../model/types";
import { EMPTY_DATA } from "../model/types";
import { Writer, type Persistence } from "./persistence";

/** The file operations this needs, so tests can run it against memory. Paths use "/". */
export interface Fs {
  /** The file's text, or null when it doesn't exist. */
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

/** Writes `path` so that it's either the old or the new text, even if the app dies mid-way. */
async function writeAtomic(fs: Fs, path: string, text: string): Promise<void> {
  await fs.write(`${path}.tmp`, text);
  await fs.remove(path);
  await fs.rename(`${path}.tmp`, path);
}

/** A file's text, falling back to a finished `.tmp` left when the app died between remove and rename. */
async function readSafe(fs: Fs, path: string): Promise<string | null> {
  return (await fs.read(path)) ?? (await fs.read(`${path}.tmp`));
}

function parse<T>(text: string | null): T | null {
  if (text === null) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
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
  if (data.core) await fs.write(`${dir}/core.json`, plain(data.core));
  if (data.active) await fs.write(`${dir}/active.json`, plain(data.active));
  const shards = new Map<number, SessionRecord[]>();
  for (const r of data.history) shards.set(shardOf(r.id), [...(shards.get(shardOf(r.id)) ?? []), r]);
  for (const [n, records] of shards) await fs.write(`${dir}/${shardName(n)}`, plain(records));
}

/**
 * @param legacy The data the app saved before it moved to files (IndexedDB), read once on the
 *   first launch that finds no files, and copied over. The old copy is left where it is.
 */
export function nativePersistence(fs: Fs, root: string, legacy?: () => Promise<AppData | null>): Persistence {
  let report: (m: string | null) => void = () => {};
  const writer = new Writer((m) => report(m));
  const data = `${root}/data`;
  /** Sessions by shard, as last loaded or saved, so a shard can be rewritten whole. */
  let shards = new Map<number, Map<string, SessionRecord>>();

  const writeShard = (n: number) => () => writeAtomic(fs, `${data}/${shardName(n)}`, plain([...(shards.get(n)?.values() ?? [])]));

  const replaceAll = async (next: AppData): Promise<void> => {
    await writer.flush();
    const dir = `${root}/next`;
    await fs.remove(dir);
    await writeAll(fs, dir, next);
    await fs.write(`${dir}/complete`, "1");
    // The swap: until `data` is back in place, load() restores whichever copy is complete.
    if (await fs.exists(data)) await fs.rename(data, `${root}/old`);
    await fs.rename(dir, data);
    await fs.remove(`${root}/old`);
    await fs.remove(`${data}/complete`);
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
        await replaceAll(start);
        return start;
      }
      const core = parse<Core>(await readSafe(fs, `${data}/core.json`));
      const active = parse<ActiveSession>(await readSafe(fs, `${data}/active.json`));
      shards = new Map();
      const history: SessionRecord[] = [];
      for (let n = 0; n < SHARDS; n++) {
        const records = parse<SessionRecord[]>(await readSafe(fs, `${data}/${shardName(n)}`)) ?? [];
        const m = new Map<string, SessionRecord>();
        for (const r of records) {
          m.set(r.id, r);
          history.push(r);
        }
        if (m.size > 0) shards.set(n, m);
      }
      return { core, active, history: history.sort((a, b) => a.index - b.index || a.finishedAt - b.finishedAt) };
    },
    saveCore(core) {
      writer.schedule("core", () => (core ? writeAtomic(fs, `${data}/core.json`, plain(core)) : fs.remove(`${data}/core.json`)));
    },
    saveActive(active) {
      writer.schedule("active", () => (active ? writeAtomic(fs, `${data}/active.json`, plain(active)) : fs.remove(`${data}/active.json`)));
    },
    saveRecord(record) {
      const n = shardOf(record.id);
      shards.set(n, (shards.get(n) ?? new Map()).set(record.id, JSON.parse(plain(record)) as SessionRecord));
      writer.schedule(`shard:${n}`, writeShard(n));
    },
    replaceAll,
    flush: () => writer.flush(),
    onError(fn) {
      report = fn;
    },
    onConflict() {},
    // One copy of the app runs on a phone, so nothing else changes these files.
    changedElsewhere: async () => false,
  };
}

/** The app's Library folder through Capacitor's Filesystem plugin. */
export async function capacitorFs(): Promise<Fs> {
  const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
  const directory = Directory.Library;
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
      } catch {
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
