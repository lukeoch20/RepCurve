import { beforeEach, expect, test, vi } from "vitest";
import { freshCore } from "../model/plan";
import type { AppData, Core, SessionRecord } from "../model/types";
import { CloudError, problemOf, type CloudApi, type CloudCopy, type CloudProblem } from "./api";
import { CloudSync, NO_LINK, readCopy, type CloudState, type Link } from "./sync";
import { accountFirst } from "../ui/Account";

const profile = { sex: "male", age: 33, heightCm: 178, bodyweightKg: 84, trainingHistory: "never", goal: "both", daysPerWeek: 4, minutesPerSession: 20, split: "full_body", injuries: [], units: "lb" } as unknown as Core["profile"];
const equipment = { dumbbells: { kind: "fixed", unit: "lb", weights: [10, 20] } } as unknown as Core["equipment"];
const newCore = (restSec = 60): Core => {
  const c = freshCore(profile, equipment, 1_000, []);
  return { ...c, settings: { ...c.settings, restSec } };
};
const rec = (id: string, index: number): SessionRecord =>
  ({ id, index, day: "full", kind: "strength", title: id, startedAt: index * 1e6 + 1, finishedAt: index * 1e6 + 2, skipped: true, sets: [], slots: [], exercises: [] }) as unknown as SessionRecord;
const data = (core: Core | null, ...ids: string[]): AppData => ({ core, active: null, history: ids.map((id, i) => rec(id, i)) });

/** The server: one saved copy for each account. */
class Server {
  copies = new Map<string, CloudCopy>();
  down: CloudProblem | null = null;
  who = "ann";
  saves: { sessions: number; replace: boolean }[] = [];
  api(): CloudApi {
    let me = "";
    const up = () => {
      if (this.down) throw new CloudError(this.down);
    };
    return {
      sendCode: async () => up(),
      verifyCode: async (email) => (up(), (me = this.who), { id: me, email }),
      signInWith: async (way) => (up(), (me = this.who), { id: me, email: "x@privaterelay.appleid.com", way }),
      signOut: async () => up(),
      rev: async () => (up(), this.copies.get(me)?.rev ?? 0),
      load: async () => (up(), structuredClone(this.copies.get(me) ?? null)),
      save: async (expected, core, sessions, replace) => {
        up();
        const c = this.copies.get(me);
        if ((c?.rev ?? 0) !== expected) return null;
        this.saves.push({ sessions: sessions.length, replace });
        const all = new Map(((replace ? [] : c?.sessions ?? []) as SessionRecord[]).map((r) => [r.id, r]));
        for (const r of sessions) all.set(r.id, r);
        this.copies.set(me, structuredClone({ rev: expected + 1, core, sessions: [...all.values()] }));
        return expected + 1;
      },
      deleteAccount: async () => (up(), this.copies.delete(me), { appleLeft: false }),
    };
  }
}

function phone(server: Server, start: AppData, link: Link = NO_LINK) {
  const p = {
    data: start,
    busy: false,
    undo: null as AppData | null,
    link,
    sync: null as unknown as CloudSync,
    ids: () => p.data.history.map((r) => r.id).sort(),
    add: (id: string) => (p.data = { ...p.data, history: [...p.data.history, rec(id, p.data.history.length)] }),
  };
  p.sync = new CloudSync(
    {
      api: server.api(),
      local: () => p.data,
      busy: () => p.busy,
      replaceLocal: async (d, undo) => {
        if (undo) p.undo = p.data;
        p.data = d;
      },
      saveLink: (l) => (p.link = l),
      changed: () => {},
      copied: () => {},
      now: () => 5,
    },
    link,
  );
  return p;
}
/** Sign in, and say yes to the storage when asked. */
async function signIn(p: ReturnType<typeof phone>, email: string, code: string) {
  await p.sync.signIn(email, code);
  if (!p.sync.state.fresh) return;
  p.sync.agree();
  await p.sync.now();
}
const ids = (s: Server, who = "ann") => (s.copies.get(who)?.sessions as SessionRecord[]).map((r) => r.id).sort();

let server: Server;
beforeEach(() => {
  vi.useFakeTimers();
  server = new Server();
});

test("the test data reads back as a valid copy", () => {
  expect(readCopy({ rev: 1, core: newCore(), sessions: [rec("a", 0)] })).not.toBeNull();
  expect(readCopy({ rev: 1, core: newCore(), sessions: [rec("a", 0), 5] })).toBeNull();
});

test("sign up, train, reinstall, sign in: everything comes back", async () => {
  const a = phone(server, data(newCore(), "s1"));
  await signIn(a, "a@b.co", "123456");
  a.add("s2");
  await a.sync.now();
  expect(server.saves).toEqual([{ sessions: 1, replace: true }, { sessions: 1, replace: false }]);

  const b = phone(server, data(null));
  await signIn(b, "a@b.co", "123456");
  expect(b.ids()).toEqual(["s1", "s2"]);
  expect(b.data.core?.profile).toEqual(a.data.core?.profile);
  expect(b.undo).toBeNull();
  // Matched up: nothing more to send.
  await b.sync.now();
  expect(server.saves).toHaveLength(2);
});

test("nothing is copied up until someone new has agreed to it", async () => {
  const a = phone(server, data(newCore(), "s1"));
  await a.sync.signInWith("apple");
  expect(a.sync.state).toMatchObject({ fresh: true, syncing: false, link: { agreed: false, person: { way: "apple" } } });
  await a.sync.now();
  expect(server.copies.size).toBe(0);
  a.sync.agree();
  await vi.advanceTimersByTimeAsync(0);
  expect(ids(server)).toEqual(["s1"]);

  // With training in the account, a new phone isn't asked again.
  const b = phone(server, data(null));
  await b.sync.signInWith("apple");
  expect(b.sync.state).toMatchObject({ fresh: false, link: { agreed: true } });
  expect(b.ids()).toEqual(["s1"]);
});

test("with the server down nothing here changes, and it's sent once it's back", async () => {
  const a = phone(server, data(newCore()));
  await signIn(a, "a@b.co", "1");
  server.down = "offline";
  a.add("s1");
  await a.sync.now();
  expect(a.sync.state).toMatchObject({ problem: "offline", syncing: false });
  expect(a.link.person).not.toBeNull();
  expect(a.ids()).toEqual(["s1"]);
  server.down = null;
  await vi.advanceTimersByTimeAsync(61_000);
  expect(ids(server)).toEqual(["s1"]);
  expect(a.sync.state.problem).toBeNull();
});

test("a server that lost its data is filled again from the phone", async () => {
  const a = phone(server, data(newCore(), "s1", "s2"));
  await signIn(a, "a@b.co", "1");
  server.copies.clear();
  await a.sync.now();
  expect(ids(server)).toEqual(["s1", "s2"]);
});

test("a second phone picks up what the first one did, but not during a workout", async () => {
  const a = phone(server, data(newCore(), "s1"));
  await signIn(a, "a@b.co", "1");
  const b = phone(server, data(null));
  await signIn(b, "a@b.co", "1");
  a.add("s2");
  await a.sync.now();
  b.busy = true;
  await b.sync.now();
  expect(b.ids()).toEqual(["s1"]);
  b.busy = false;
  await b.sync.now();
  expect(b.ids()).toEqual(["s1", "s2"]);
});

async function split() {
  const a = phone(server, data(newCore(), "s1"));
  await signIn(a, "a@b.co", "1");
  const b = phone(server, data(null));
  await signIn(b, "a@b.co", "1");
  a.add("fromA");
  b.add("fromB");
  await a.sync.now();
  await b.sync.now();
  return b;
}
test("different workouts on two phones are never dropped without asking", async () => {
  const b = await split();
  expect(b.sync.state.question?.cloud?.history).toHaveLength(2);
  expect(ids(server)).toEqual(["fromA", "s1"]);
  expect(b.ids()).toEqual(["fromB", "s1"]);
  await b.sync.answer("account");
  expect(b.ids()).toEqual(["fromA", "s1"]);
  expect(b.undo?.history.map((r) => r.id)).toContain("fromB");
});
test("keeping the phone's replaces the account's", async () => {
  const b = await split();
  await b.sync.answer("phone");
  expect(ids(server)).toEqual(["fromB", "s1"]);
  expect(b.sync.state.question).toBeNull();
});

test("signing in with a plan already set up again brings the account's workouts, with an undo", async () => {
  const a = phone(server, data(newCore(), "s1"));
  await signIn(a, "a@b.co", "1");
  const b = phone(server, data(newCore(90)));
  await signIn(b, "a@b.co", "1");
  expect(b.ids()).toEqual(["s1"]);
  expect(b.undo?.core?.settings.restSec).toBe(90);
});

test("sessions lost on this phone come back; ones removed by restoring a backup are asked about", async () => {
  const a = phone(server, data(newCore(), "s1", "s2"));
  await signIn(a, "a@b.co", "1");
  a.data = { ...a.data, history: a.data.history.slice(0, 1) };
  await a.sync.now();
  expect(a.ids()).toEqual(["s1", "s2"]);

  a.sync.replacing(true);
  a.data = { ...a.data, history: a.data.history.slice(0, 1) };
  await a.sync.now();
  expect(a.sync.state.question).not.toBeNull();
  expect(ids(server)).toEqual(["s1", "s2"]);
});

test("another person's account doesn't get this phone's workouts without asking", async () => {
  const a = phone(server, data(newCore(), "s1"));
  await signIn(a, "a@b.co", "1");
  await a.sync.signOut();
  expect(a.ids()).toEqual(["s1"]);
  server.who = "bob";
  await signIn(a, "b@b.co", "1");
  expect(server.copies.has("bob")).toBe(false);
  expect(a.sync.state.question?.cloud).toBeNull();
  await a.sync.answer("phone");
  expect(ids(server, "bob")).toEqual(["s1"]);
});

test("a copy that can't be read is left alone, here and there", async () => {
  server.copies.set("ann", { rev: 3, core: { junk: 1 }, sessions: [] });
  const a = phone(server, data(newCore(), "s1"));
  await signIn(a, "a@b.co", "1");
  expect(a.sync.state.problem).toBe("damaged");
  expect(a.ids()).toEqual(["s1"]);
  expect(server.copies.get("ann")!.rev).toBe(3);
});

test("weight from Apple Health never leaves the phone, and stays when the account's copy is loaded", async () => {
  const core = newCore();
  const a = phone(server, data({ ...core, profile: { ...core.profile, bodyweightKg: 77.7 }, healthWeight: { typedKg: 84 } }));
  await signIn(a, "a@b.co", "1");
  expect(JSON.stringify(server.copies.get("ann"))).not.toMatch(/77\.7|healthWeight/);
  const c = server.copies.get("ann")!;
  server.copies.set("ann", { rev: c.rev + 1, core: c.core, sessions: [rec("s1", 0)] });
  await a.sync.now();
  expect(a.ids()).toEqual(["s1"]);
  expect(a.data.core).toMatchObject({ profile: { bodyweightKg: 77.7 }, healthWeight: { typedKg: 84 } });
});

test("an ended sign-in says so and keeps the workouts; deleting the account does too", async () => {
  const a = phone(server, data(newCore(), "s1"));
  await signIn(a, "a@b.co", "1");
  server.down = "signedOut";
  await a.sync.now();
  expect(a.sync.state).toMatchObject({ problem: "signedOut", link: { person: null, ended: true } });
  server.down = null;
  await signIn(a, "a@b.co", "1");
  server.down = "offline";
  await expect(a.sync.deleteAccount()).rejects.toThrow();
  expect(a.link.person).not.toBeNull();
  server.down = null;
  await a.sync.deleteAccount();
  expect(server.copies.size).toBe(0);
  expect(a.link).toEqual(NO_LINK);
  expect(a.ids()).toEqual(["s1"]);
});

test("answers to the health questions never leave the phone, and stay when the account's copy is used", async () => {
  const health = { at: 5, answers: { condition: true, symptoms: false, limited: false } };
  const a = phone(server, data({ ...newCore(), health }, "s1"));
  await signIn(a, "a@b.co", "123456");
  expect(server.copies.get("ann")!.core).not.toHaveProperty("health");

  // Answering again changes nothing in the account.
  a.data = { ...a.data, core: { ...a.data.core!, health: { ...health, clearedAt: 6 } } };
  await a.sync.now();
  expect(server.saves).toHaveLength(1);

  // Another phone trains: this one takes its workout and keeps its own answers. A new phone has none.
  const b = phone(server, data(null));
  await signIn(b, "a@b.co", "123456");
  expect(b.data.core).not.toHaveProperty("health");
  b.add("s2");
  await b.sync.now();
  await a.sync.now();
  expect(a.ids()).toEqual(["s1", "s2"]);
  expect(a.data.core?.health).toEqual({ ...health, clearedAt: 6 });
});

test("health answers from an earlier copy are dropped, and never move to someone else's training", async () => {
  const health = { at: 5, answers: { condition: false, symptoms: false, limited: false } };
  expect(readCopy({ rev: 1, core: { ...newCore(), health }, sessions: [] })?.core).not.toHaveProperty("health");

  server.copies.set("bob", { rev: 3, core: newCore(90), sessions: [rec("b1", 0)] });
  const a = phone(server, data({ ...newCore(), health }, "s1"));
  await signIn(a, "a@b.co", "123456");
  await a.sync.signOut();
  server.who = "bob";
  await signIn(a, "bob@b.co", "123456");
  expect(a.sync.state.question).not.toBeNull();
  await a.sync.answer("account");
  expect(a.ids()).toEqual(["b1"]);
  expect(a.data.core).not.toHaveProperty("health");
});

test("server answers are told apart", () => {
  expect(problemOf({ message: "TypeError: Failed to fetch" }, 0)).toBe("offline");
  expect(problemOf({ message: "x" }, 540)).toBe("offline");
  expect(problemOf({ code: "otp_expired" }, 403)).toBe("code");
  expect(problemOf({ code: "over_email_send_rate_limit" }, 429)).toBe("wait");
  expect(problemOf({ code: "PGRST301" }, 401)).toBe("signedOut");
  expect(problemOf({ code: "PGRST202", message: "no function" }, 404)).toBe("other");
});

test("the account screen comes first, but never locks out someone the server dropped or can't reach", () => {
  const state = (link: Partial<Link>, rest: Partial<CloudState> = {}): CloudState => ({ link: { ...NO_LINK, ...link }, syncing: false, problem: null, question: null, fresh: false, appleLeft: false, ...rest });
  const person = { id: "ann", email: "a@b.co" };
  // Required: new people, and people who already have a plan here.
  expect(accountFirst(state({}), false, true, false)).toBe(true);
  expect(accountFirst(state({}), true, true, true)).toBe(true);
  // Skippable: new people only, until they skip.
  expect(accountFirst(state({}), false, false, false)).toBe(true);
  expect(accountFirst(state({}), false, false, true)).toBe(false);
  expect(accountFirst(state({}), true, false, false)).toBe(false);
  // Signed in with the server down, or signed out by the server: the app opens.
  expect(accountFirst(state({ person }, { problem: "offline" }), true, true, false)).toBe(false);
  expect(accountFirst(state({ ended: true }), true, true, false)).toBe(false);
  expect(accountFirst(state({ person }, { fresh: true }), true, true, false)).toBe(true);
});
