import { describe, expect, it } from "vitest";
import { newCore } from "../model/plan";
import { withHealthWeight } from "../model/healthWeight";
import type { ActiveSession, AppData, SessionRecord } from "../model/types";
import { nativePersistence, SHARDS, shardOf, type Fs } from "./nativeStore";
import type { Equipment, Profile } from "@repcurve/shared";

/** Files in memory. Folders exist while any file sits under them. `failAfter` makes the nth write onward throw. */
function memFs() {
  const files = new Map<string, string>();
  const state = { writes: 0, failAfter: Infinity };
  const under = (p: string) => [...files.keys()].filter((k) => k === p || k.startsWith(`${p}/`));
  const fs: Fs = {
    read: async (p) => files.get(p) ?? null,
    async write(p, t) {
      if (++state.writes > state.failAfter) throw new Error("disk full");
      files.set(p, t);
    },
    async rename(from, to) {
      if (under(to).length > 0) throw new Error("exists");
      for (const k of under(from)) {
        files.set(to + k.slice(from.length), files.get(k)!);
        files.delete(k);
      }
    },
    async remove(p) {
      for (const k of under(p)) files.delete(k);
    },
    exists: async (p) => under(p).length > 0,
  };
  return { fs, files, state };
}

const profile: Profile = {
  sex: "female", age: 40, heightCm: 165, bodyweightKg: 65, trainingHistory: "never", goal: "both",
  daysPerWeek: 3, minutesPerSession: 20, injuries: [], units: "kg",
};
const equipment: Equipment = { dumbbells: { kind: "none" }, treadmill: false, mat: true, abRoller: false, pullupBar: false, bench: true, bands: [] };
const rec = (i: number): SessionRecord => ({
  id: `r${i}`, index: i, kind: "strength", name: "Full body A", week: 1, startedAt: i, finishedAt: i,
  activeMinutes: 20, plan: {} as SessionRecord["plan"], changes: [], cardio: null, deload: false, comeback: false, skipped: false, sets: [],
});
const data = (n: number): AppData => ({ core: { ...newCore(profile, equipment, 0), nextIndex: n }, active: null, history: Array.from({ length: n }, (_, i) => rec(i)) });

describe("iPhone file storage", () => {
  it("saves and reloads core, the workout under way and every session", async () => {
    const { fs } = memFs();
    const a = nativePersistence(fs, "rc");
    expect(await a.load()).toEqual({ core: null, active: null, history: [] });
    const d = data(40);
    a.saveCore(d.core);
    for (const r of d.history) a.saveRecord(r);
    await a.flush();
    const b = await nativePersistence(fs, "rc").load();
    expect(b.core).toEqual(d.core);
    expect(b.history.map((r) => r.id)).toEqual(d.history.map((r) => r.id));
  });

  it("opens a new install in a few file calls, since each waits for the last", async () => {
    const { fs } = memFs();
    let calls = 0;
    const counted = new Proxy(fs, { get: (t, k: keyof Fs) => (...a: string[]) => (calls++, (t[k] as (...x: string[]) => unknown)(...a)) });
    await nativePersistence(counted, "rc").load();
    expect(calls).toBeLessThan(20);
  });

  it("spreads sessions over a fixed set of small files", () => {
    const used = new Set(Array.from({ length: 500 }, (_, i) => shardOf(`id-${i}`)));
    expect(used.size).toBe(SHARDS);
  });

  it("copies an earlier build's data over on first launch, once", async () => {
    const { fs } = memFs();
    let calls = 0;
    const legacy = async () => {
      calls++;
      return data(5);
    };
    expect((await nativePersistence(fs, "rc", legacy).load()).history).toHaveLength(5);
    expect((await nativePersistence(fs, "rc", legacy).load()).history).toHaveLength(5);
    expect(calls).toBe(1);
  });

  it("a restore that fails part way leaves the old data in place", async () => {
    const { fs, state } = memFs();
    const a = nativePersistence(fs, "rc");
    await a.load();
    await a.replaceAll(data(10));
    state.writes = 0;
    state.failAfter = 3;
    await expect(nativePersistence(fs, "rc").replaceAll(data(50))).rejects.toThrow("disk full");
    state.failAfter = Infinity;
    const after = await nativePersistence(fs, "rc").load();
    expect(after.history).toHaveLength(10);
    expect(after.core!.nextIndex).toBe(10);
  });

  it("a restore interrupted mid-swap finishes on the next launch", async () => {
    const { fs, files } = memFs();
    const a = nativePersistence(fs, "rc");
    await a.load();
    await a.replaceAll(data(10));
    // The new copy is complete and the old one moved aside, but the app died before the swap ended.
    await nativePersistence(fs, "other").replaceAll(data(20));
    for (const k of [...files.keys()]) {
      if (k.startsWith("rc/data/")) files.set(k.replace("rc/data/", "rc/old/"), files.get(k)!), files.delete(k);
      if (k.startsWith("other/data/")) files.set(k.replace("other/data/", "rc/next/"), files.get(k)!), files.delete(k);
    }
    files.set("rc/next/complete", "1");
    const after = await nativePersistence(fs, "rc").load();
    expect(after.history).toHaveLength(20);
    expect([...files.keys()].some((k) => k.startsWith("rc/old") || k.startsWith("rc/next"))).toBe(false);
  });

  it("a file write that died before its move is still read", async () => {
    const { fs, files } = memFs();
    const a = nativePersistence(fs, "rc");
    await a.load();
    await a.replaceAll(data(3));
    const core = files.get("rc/data/core.json")!;
    files.delete("rc/data/core.json");
    files.set("rc/data/core.json.tmp", core);
    expect((await nativePersistence(fs, "rc").load()).core!.nextIndex).toBe(3);
  });

  it("a damaged setup file is reported, not mistaken for a new install, and is kept when replaced", async () => {
    const { fs, files } = memFs();
    await nativePersistence(fs, "rc").replaceAll(data(6));
    files.set("rc/data/core.json", '{"version":3,"prof');
    const a = nativePersistence(fs, "rc");
    const loaded = await a.load();
    expect(loaded.core).toBeNull();
    expect(loaded.history).toHaveLength(6);
    expect(loaded.damage).toEqual({ core: { text: '{"version":3,"prof' } });
    // Still reported on the next launch, until something replaces it.
    expect((await nativePersistence(fs, "rc").load()).damage?.core).toBeDefined();
    a.saveCore(data(1).core);
    await a.flush();
    expect(files.get("rc/damaged-core.json")).toBe('{"version":3,"prof');
    const after = await nativePersistence(fs, "rc").load();
    expect(after.core!.nextIndex).toBe(1);
    expect(after.damage).toBeUndefined();
  });

  it("a damaged file falls back to the finished write beside it", async () => {
    const { fs, files } = memFs();
    await nativePersistence(fs, "rc").replaceAll(data(3));
    files.set("rc/data/core.json.tmp", files.get("rc/data/core.json")!);
    files.set("rc/data/core.json", "");
    const after = await nativePersistence(fs, "rc").load();
    expect(after.core!.nextIndex).toBe(3);
    expect(after.damage).toBeUndefined();
  });

  it("damaged session files are reported once and kept, and later saves don't lose them", async () => {
    const { fs, files } = memFs();
    await nativePersistence(fs, "rc").replaceAll(data(6));
    const name = [...files.keys()].find((k) => k.includes("data/shard-"))!.replace("rc/data/", "");
    files.set(`rc/data/${name}`, "[{");
    const a = nativePersistence(fs, "rc");
    const loaded = await a.load();
    expect(loaded.damage).toEqual({ sessions: true });
    expect(loaded.history.length).toBeLessThan(6);
    for (const r of data(40).history) a.saveRecord(r);
    await a.flush();
    expect(files.get(`rc/damaged-${name}`)).toBe("[{");
    const after = await nativePersistence(fs, "rc").load();
    expect(after.history).toHaveLength(40);
    expect(after.damage).toBeUndefined();
  });

  it("a file that won't open is left alone and read again next time", async () => {
    const { fs, files } = memFs();
    await nativePersistence(fs, "rc").replaceAll(data(6));
    const locked: Fs = { ...fs, read: async () => Promise.reject(new Error("locked")) };
    const before = new Map(files);
    const loaded = await nativePersistence(locked, "rc").load();
    expect(loaded.damage?.core).toEqual({ text: null });
    expect(loaded.damage?.sessions).toBe(true);
    expect(files).toEqual(before);
    expect((await nativePersistence(fs, "rc").load()).history).toHaveLength(6);
  });

  it("restoring a backup keeps the damaged file, and a reset removes it", async () => {
    const { fs, files } = memFs();
    await nativePersistence(fs, "rc").replaceAll(data(6));
    files.set("rc/data/core.json", "broken");
    const a = nativePersistence(fs, "rc");
    await a.load();
    await a.replaceAll(data(2));
    expect(files.get("rc/damaged-core.json")).toBe("broken");
    expect((await a.load()).history).toHaveLength(2);
    await a.replaceAll({ core: null, active: null, history: [] });
    expect([...files.keys()]).toEqual([]);
  });
});

/** The same files, but the app dies at the nth change to them: that one and all later ones never happen. */
function dyingAt(fs: Fs, n: number): Fs {
  let ops = 0;
  const alive = () => ++ops < n;
  const never = new Promise<void>(() => {});
  return {
    ...fs,
    write: (p, t) => (alive() ? fs.write(p, t) : never),
    rename: (a, b) => (alive() ? fs.rename(a, b) : never),
    remove: (p) => (alive() ? fs.remove(p) : never),
  };
}
const settled = () => new Promise((r) => setTimeout(r, 5));

describe("finishing a workout on the iPhone", () => {
  const before = data(3);
  const active = { id: "r3", index: 3 } as unknown as ActiveSession;
  const after = data(4);

  it("is saved whole or not at all, wherever the app dies", async () => {
    const seen = new Set<string>();
    for (let n = 1; n < 30; n++) {
      const { fs, files } = memFs();
      await nativePersistence(fs, "rc").replaceAll({ ...before, active });
      const a = nativePersistence(dyingAt(fs, n), "rc");
      // Dying while it opens counts too.
      await Promise.race([a.load(), settled()]);
      a.saveCore(after.core);
      a.saveActive(null);
      a.saveRecord(rec(3));
      await settled();
      const b = await nativePersistence(fs, "rc").load();
      const got = `${b.core!.nextIndex} ${b.active?.id ?? "-"} ${b.history.length}`;
      expect(["3 r3 3", "4 - 4"], `died at change ${n}`).toContain(got);
      expect(b.damage).toBeUndefined();
      expect([...files.keys()].filter((k) => k.includes("changes"))).toEqual([]);
      seen.add(got);
    }
    expect(seen.size).toBe(2);
  });

  it("carries on after a failed save without going back to older data", async () => {
    const { fs, state } = memFs();
    const a = nativePersistence(fs, "rc");
    await a.load();
    // The note of the changes is written, then the disk is full.
    state.writes = 0;
    state.failAfter = 1;
    a.saveCore(after.core);
    a.saveRecord(rec(3));
    await a.flush();
    state.failAfter = Infinity;
    a.saveCore({ ...after.core!, nextIndex: 9 });
    await a.flush();
    const b = await nativePersistence(fs, "rc").load();
    expect([b.core!.nextIndex, b.history.length]).toEqual([9, 1]);
  });

  it("doesn't bring back a finished workout from a leftover temporary file", async () => {
    const { fs, files } = memFs();
    const a = nativePersistence(fs, "rc");
    await a.replaceAll({ ...before, active });
    files.set("rc/data/active.json.tmp", files.get("rc/data/active.json")!);
    a.saveActive(null);
    await a.flush();
    expect((await nativePersistence(fs, "rc").load()).active).toBeNull();
  });
});

describe("a body weight from Apple Health", () => {
  it("is kept only in the folder iPhone backups leave out", async () => {
    const { fs, files } = memFs();
    const apart = memFs();
    const open = () => nativePersistence(fs, "rc", undefined, apart.fs);
    const a = open();
    await a.load();
    const core = withHealthWeight(data(1).core!, 71.3);
    a.saveCore(core);
    a.saveRecord(rec(0));
    await a.flush();
    expect([...files.values()].join()).not.toContain("71.3");
    expect((await open().load()).core).toEqual(core);
    // A new iPhone set up from a backup doesn't have that folder: the typed weight is used.
    expect((await nativePersistence(fs, "rc", undefined, memFs().fs).load()).core).toEqual(data(1).core);
    // A setup without it removes the file.
    const b = open();
    b.saveCore(data(1).core);
    await b.flush();
    expect(apart.files.size).toBe(0);
  });
});
