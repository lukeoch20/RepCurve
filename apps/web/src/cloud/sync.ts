/**
 * Keeps a copy of the training in the person's account. The phone stays the source of truth: the app
 * always saves there first, and this only copies afterwards, so a server that's asleep, unreachable
 * or gone never gets in the way of a workout.
 *
 * What this phone last saw in the account is remembered (`Base`): its revision, and a fingerprint of
 * each thing sent. That tells a change made here from one made on another phone. When both changed and
 * neither holds everything the other has, the person chooses; nothing is dropped quietly.
 *
 * A workout under way isn't copied: it goes up once finished. Body weight from Apple Health and the
 * answers to the health questions (`core.health`) never are: they stay on the phone.
 */
import { BACKUP_FORMAT, BACKUP_VERSION, parseBackup, stable } from "../model/backup";
import { withHealthWeight, withoutHealthWeight } from "../model/healthWeight";
import type { AppData, Core, SessionRecord } from "../model/types";
import type { Provider } from "../platform/providerSignIn";
import { CloudError, type CloudApi, type CloudCopy, type CloudProblem, type Person } from "./api";

export interface Base {
  rev: number;
  core: string;
  sessions: Record<string, string>;
}
/** Kept on this device. */
export interface Link {
  person: Person | null;
  username: string | null;
  /** Null until this phone and the account have been matched up. */
  base: Base | null;
  /** The person replaced everything here (restored a backup): ask before the account loses sessions, or gives them back. */
  replace: boolean;
  /** Whose account this phone's training was last copied to, kept after signing out. */
  owner: string | null;
  lastAt: number | null;
  /** The sign-in stopped working by itself. The app stays usable: only a chosen sign-out closes it. */
  ended: boolean;
}
export const NO_LINK: Link = { person: null, username: null, base: null, replace: false, owner: null, lastAt: null, ended: false };

/** Two copies that have to be chosen between. `cloud` is null when the account has nothing saved yet. */
export interface Question {
  cloud: AppData | null;
  local: AppData;
}
export interface CloudState {
  link: Link;
  syncing: boolean;
  problem: CloudProblem | "damaged" | null;
  question: Question | null;
  /**
   * The server says this account has no username yet. The person agrees to their data being stored
   * where they pick one, so nothing is copied up before that.
   */
  nameless: boolean;
  /** The account was deleted here, but RepCurve is still listed in the person's Apple Account. */
  appleLeft: boolean;
}

/** 53-bit string hash (cyrb53): only ever compared with others made here. */
function hash(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const prints = new WeakMap<object, string>();
/** Same content, same fingerprint, whatever order the keys are in. */
function print(x: object, content: () => object): string {
  let p = prints.get(x);
  if (!p) prints.set(x, (p = hash(stable(content()))));
  return p;
}
/** The setup as the account may have it: without Apple Health's weight or the answers to the health questions. */
export function forAccount(core: Core): Core {
  const { health: _, ...rest } = withoutHealthWeight(core);
  return rest;
}
const printCore = (c: Core) => print(c, () => forAccount(c));
const printRecord = (r: SessionRecord) => print(r, () => r);

export function baseOf(rev: number, core: Core, history: SessionRecord[]): Base {
  return { rev, core: printCore(core), sessions: Object.fromEntries(history.map((r) => [r.id, printRecord(r)])) };
}

export function changesSince(base: Base, d: AppData): { core: boolean; sessions: SessionRecord[]; missing: boolean } {
  const here = new Set(d.history.map((r) => r.id));
  return {
    core: !!d.core && printCore(d.core) !== base.core,
    sessions: d.history.filter((r) => base.sessions[r.id] !== printRecord(r)),
    missing: Object.keys(base.sessions).some((id) => !here.has(id)),
  };
}

/** What to do with two copies when there's no telling which came from which. */
export function settle(local: AppData, cloud: AppData): "same" | "send" | "load" | "ask" {
  if (!local.core) return "load";
  const here = new Set(local.history.map((r) => r.id));
  const there = new Set(cloud.history.map((r) => r.id));
  const a = baseOf(0, local.core, local.history);
  const b = baseOf(0, cloud.core!, cloud.history);
  if (stable(a) === stable(b)) return "same";
  // One holds every session the other has, so it carries on from it.
  if (there.size > 0 && [...there].every((id) => here.has(id))) return "send";
  if (there.size > 0 && [...here].every((id) => there.has(id))) return "load";
  return "ask";
}

/** The account's copy, checked and brought up to date like any backup. Null when it can't be used. */
export function readCopy(copy: CloudCopy): AppData | null {
  const r = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, core: copy.core, active: null, history: copy.sessions }));
  // Fewer sessions than were saved means some couldn't be read: don't treat that as the whole copy.
  return r.ok && r.data.core && r.data.history.length === copy.sessions.length ? { ...r.data, core: forAccount(r.data.core), active: null } : null;
}

export interface Deps {
  api: CloudApi;
  /** What the app holds now, or null when it isn't safe to copy (still loading, or not saved here). */
  local(): AppData | null;
  /** A workout is under way: don't swap the data out from under it. */
  busy(): boolean;
  /** Replace what's here with the account's copy. `undo`: keep what was here, so it can be undone. */
  replaceLocal(data: AppData, undo: boolean): Promise<void>;
  saveLink(link: Link): void;
  changed(state: CloudState): void;
  /** The account is up to date with this phone. */
  copied(now: number): void;
  now(): number;
}

export const DEBOUNCE_MS = 3_000;
export const RETRY_MS = 60_000;

export class CloudSync {
  state: CloudState;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  /** Goes up on sign-in, sign-out and deletion, so an answer to an older request is dropped. */
  private epoch = 0;

  constructor(private d: Deps, link: Link) {
    this.state = { link, syncing: false, problem: null, question: null, nameless: false, appleLeft: false };
  }

  private set(patch: Partial<CloudState>): void {
    this.state = { ...this.state, ...patch };
    this.d.changed(this.state);
  }
  private setLink(patch: Partial<Link>): void {
    const link = { ...this.state.link, ...patch };
    this.d.saveLink(link);
    this.set({ link });
  }

  /** Something changed here: copy it up shortly, together with whatever follows. */
  soon(delay = DEBOUNCE_MS): void {
    if (!this.state.link.person) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.now(), delay);
  }

  /** Bring the two copies in line now. Never rejects; a failure is kept in `state.problem` and retried. */
  now(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.state.link.person || this.state.question) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        this.soon();
      }
    });
    return this.running;
  }

  private async run(): Promise<void> {
    const epoch = this.epoch;
    this.set({ syncing: true });
    let problem: CloudState["problem"] = null;
    try {
      await this.step(epoch);
    } catch (e) {
      problem = e instanceof CloudError ? e.problem : "other";
    }
    if (epoch !== this.epoch) return;
    if (problem === null && this.state.problem === "damaged") problem = "damaged";
    this.set({ syncing: false, problem });
    if (problem === "signedOut") this.leave(true);
    else if (problem === "offline" || problem === "wait" || problem === "other") this.soon(RETRY_MS);
  }

  private async step(epoch: number): Promise<void> {
    const { api } = this.d;
    if (this.state.problem === "damaged") this.set({ problem: null });
    const local = this.d.local();
    if (!local) return;
    if (this.state.link.username === null) {
      const username = await api.username();
      if (epoch !== this.epoch) return;
      if (username !== null) this.setLink({ username });
      this.set({ nameless: username === null });
      if (username === null) return;
    }
    const rev = await api.rev();
    if (epoch !== this.epoch) return;
    const { base, replace, person, owner } = this.state.link;
    if (rev === 0) {
      if (!local.core) return;
      // Training last copied to someone else's account isn't put in this one without asking.
      if (!base && owner && owner !== person!.id) return this.set({ question: { cloud: null, local } });
      // Nothing there: a new account, or a server that lost its data. This phone has it all.
      return this.send(epoch, 0, local, null);
    }
    if (base && local.core && base.rev === rev) {
      const c = changesSince(base, local);
      if (!c.missing) return c.core || c.sessions.length ? this.send(epoch, rev, local, c.sessions) : this.done();
    }
    // Another phone saved, this one was just signed in, or it lost something: look at the whole copy.
    const copy = await api.load();
    if (epoch !== this.epoch || !copy) return;
    const cloud = readCopy(copy);
    if (!cloud) return this.set({ problem: "damaged" });
    const since = base && local.core && !replace ? changesSince(base, local) : null;
    const clean = since !== null && !since.core && !since.missing && since.sessions.length === 0;
    const stranger = !base && owner !== null && owner !== person!.id && local.core !== null;
    const verdict = clean ? "load" : replace || stranger ? "ask" : settle(local, cloud);
    if (verdict === "same") return this.link(copy.rev, local);
    if (verdict === "send") return this.send(epoch, copy.rev, local, null);
    if (this.d.busy()) return;
    if (verdict === "ask") return this.set({ question: { cloud, local } });
    if (this.d.local() !== local) return void (this.again = true);
    await this.take(epoch, copy.rev, cloud, local, !clean);
  }

  /** Send everything (`sessions` null) or only the sessions given. */
  private async send(epoch: number, rev: number, local: AppData, sessions: SessionRecord[] | null): Promise<void> {
    const core = forAccount(local.core!);
    const next = await this.d.api.save(rev, core, sessions ?? local.history, sessions === null);
    if (epoch !== this.epoch) return;
    // Another phone got in first: look again.
    if (next === null) return void (this.again = true);
    this.link(next, local);
    if (this.d.local() !== local) this.again = true;
  }

  private link(rev: number, d: AppData): void {
    this.setLink({ base: baseOf(rev, d.core!, d.history), replace: false, owner: this.state.link.person!.id });
    this.done();
  }
  private done(): void {
    const now = this.d.now();
    this.setLink({ lastAt: now, replace: false });
    this.d.copied(now);
  }

  private async take(epoch: number, rev: number, cloud: AppData, local: AppData, undo: boolean): Promise<void> {
    // The weight from Apple Health lives on this phone only, so it stays when the rest is replaced.
    let core = local.core?.healthWeight ? withHealthWeight(cloud.core!, local.core.profile.bodyweightKg, local.core.healthWeight.log) : cloud.core!;
    // So do the health answers, unless they were for someone else's training: then they're asked again.
    const { owner, person } = this.state.link;
    if (local.core?.health && (owner === null || owner === person!.id)) core = { ...core, health: local.core.health };
    await this.d.replaceLocal({ ...cloud, core }, undo && local.core !== null);
    if (epoch !== this.epoch) return;
    this.link(rev, cloud);
  }

  /** The person chose between the two copies. */
  async answer(keep: "account" | "phone"): Promise<void> {
    const q = this.state.question;
    if (!q || this.running) return;
    const epoch = this.epoch;
    this.set({ question: null, syncing: true, problem: null });
    this.running = (async () => {
      let problem: CloudState["problem"] = null;
      try {
        const local = this.d.local() ?? q.local;
        if (keep === "phone") {
          const rev = await this.d.api.rev();
          if (epoch === this.epoch) await this.send(epoch, rev, local, null);
        } else {
          const copy = await this.d.api.load();
          const cloud = copy && readCopy(copy);
          if (epoch === this.epoch && copy && cloud) await this.take(epoch, copy.rev, cloud, local, true);
        }
      } catch (e) {
        problem = e instanceof CloudError ? e.problem : "other";
      }
      if (epoch !== this.epoch) return;
      // Not done: the question comes back at the next try.
      this.set({ syncing: false, problem });
      if (problem === "signedOut") this.leave(true);
      else if (problem) this.soon(RETRY_MS);
    })().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        this.soon();
      }
    });
    return this.running;
  }

  /** Everything here is about to be replaced on purpose, e.g. by a backup file. */
  replacing(on: boolean): void {
    if (this.state.link.person && this.state.link.base) this.setLink({ replace: on });
  }

  // ---- The account ---------------------------------------------------------------------------

  async signIn(email: string, code: string): Promise<void> {
    await this.enter(await this.d.api.verifyCode(email, code));
  }
  async signInWith(provider: Provider): Promise<void> {
    await this.enter(await this.d.api.signInWith(provider));
  }
  private async enter(person: Person): Promise<void> {
    this.epoch++;
    this.setLink({ person, username: null, base: null, replace: false, lastAt: null, ended: false });
    this.set({ problem: null, question: null, syncing: false, nameless: false, appleLeft: false });
    // Any request still out belongs to before.
    await this.running;
    await this.now();
  }

  async setUsername(name: string): Promise<"ok" | "taken" | "reserved" | "invalid"> {
    const epoch = this.epoch;
    const r = await this.d.api.setUsername(name);
    if (r === "ok" && epoch === this.epoch) {
      const first = this.state.nameless;
      this.setLink({ username: name });
      this.set({ nameless: false });
      if (first) void this.now();
    }
    return r;
  }

  /** Forget the sign-in on this phone. The training here and in the account both stay. */
  private leave(ended: boolean): void {
    this.epoch++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.setLink({ person: null, username: null, base: null, replace: false, lastAt: null, ended });
    this.set({ question: null, syncing: false, nameless: false });
  }
  async signOut(): Promise<void> {
    this.leave(false);
    this.set({ problem: null });
    await this.d.api.signOut().catch(() => {});
  }

  /** Delete the account and everything in it. The training on this phone stays. Rejects if it didn't happen. */
  async deleteAccount(): Promise<void> {
    const { appleLeft } = await this.d.api.deleteAccount();
    await this.signOut();
    this.setLink({ owner: null });
    this.set({ appleLeft });
  }
}
