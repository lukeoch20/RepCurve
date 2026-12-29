import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, expect, test } from "vitest";

/** supabase/accounts.sql run on a real Postgres, with stand-ins for what Supabase provides. */
const SQL = readFileSync(new URL("../../../../supabase/accounts.sql", import.meta.url), "utf8");
const ANN = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  await db.exec(SQL);
}, 60_000);

beforeEach(async () => {
  await db.exec(`delete from auth.users; insert into auth.users values ('${ANN}'), ('${BOB}');`);
});

/** Runs one query as a signed-in person, or as nobody. */
async function as<T = unknown>(uid: string | null, sql: string, params: unknown[] = []): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [uid ?? ""]);
    await tx.exec(`set local role ${uid ? "authenticated" : "anon"}`);
    const r = await tx.query<{ v: T }>(sql, params);
    return r.rows[0]?.v as T;
  });
}
const save = (uid: string | null, expected: number, sessions: { id: string; n?: number }[], replace = false, core: unknown = { a: 1 }) =>
  as<number | null>(uid, "select public.save_training($1, $2::jsonb, $3::jsonb, $4) as v", [expected, JSON.stringify(core), JSON.stringify(sessions), replace]);
const load = (uid: string) => as<{ rev: number; core: unknown; sessions: { id: string; n?: number }[] } | null>(uid, "select public.load_training() as v");
const name = (uid: string, n: string) => as<string>(uid, "select public.set_username($1) as v", [n]);

test("running the file twice keeps the data", async () => {
  await save(ANN, 0, [{ id: "s1" }]);
  await db.exec(SQL);
  expect((await load(ANN))?.sessions).toEqual([{ id: "s1" }]);
});

test("each person sees and changes only their own training", async () => {
  expect(await save(ANN, 0, [{ id: "s1", n: 1 }])).toBe(1);
  expect(await load(BOB)).toBeNull();
  // The same session id, and a replace, in another account: nothing crosses over.
  expect(await save(BOB, 0, [{ id: "s1", n: 9 }], true)).toBe(1);
  expect(await load(ANN)).toEqual({ rev: 1, core: { a: 1 }, sessions: [{ id: "s1", n: 1 }] });
});

test("signed-out callers and direct table access are refused", async () => {
  for (const f of ["my_username()", "training_rev()", "load_training()", "delete_account()", "set_username('abc')"]) {
    await expect(as(null, `select public.${f} as v`)).rejects.toThrow(/permission denied/);
  }
  await expect(save(null, 0, [])).rejects.toThrow(/permission denied/);
  for (const t of ["profiles", "training", "sessions"]) {
    await expect(as(ANN, `select count(*) as v from repcurve.${t}`)).rejects.toThrow(/permission denied/);
  }
});

test("a save from a phone that is behind changes nothing", async () => {
  await save(ANN, 0, [{ id: "s1" }]);
  await save(ANN, 1, [{ id: "s2" }]);
  expect(await save(ANN, 1, [{ id: "s3" }], true, { a: 2 })).toBeNull();
  const now = await load(ANN);
  expect(now).toMatchObject({ rev: 2, core: { a: 1 } });
  expect(now!.sessions.map((s) => s.id).sort()).toEqual(["s1", "s2"]);
});

test("a save updates sessions, removes others only on replace, and is all or nothing", async () => {
  await save(ANN, 0, [{ id: "s1", n: 1 }, { id: "s2" }]);
  await save(ANN, 1, [{ id: "s1", n: 2 }]);
  expect((await load(ANN))!.sessions).toHaveLength(2);
  await expect(save(ANN, 2, [{ id: "s3" }, {} as { id: string }], true)).rejects.toThrow();
  expect(await load(ANN)).toMatchObject({ rev: 2 });
  expect((await load(ANN))!.sessions).toHaveLength(2);
  await save(ANN, 2, [{ id: "s1", n: 2 }], true);
  expect((await load(ANN))!.sessions).toEqual([{ id: "s1", n: 2 }]);
});

test("usernames are unique whatever the case, checked, and can be changed", async () => {
  expect(await name(ANN, "Luke_1")).toBe("ok");
  expect(await name(BOB, "luke_1")).toBe("taken");
  expect(await name(BOB, "RepCurve")).toBe("reserved");
  for (const bad of ["ab", "has space", "a".repeat(21), "naïve", "ok_name\n"]) expect(await name(BOB, bad)).toBe("invalid");
  expect(await name(ANN, "Other")).toBe("ok");
  expect(await name(BOB, "luke_1")).toBe("ok");
  expect(await as(ANN, "select public.my_username() as v")).toBe("Other");
});

test("deleting an account removes everything of theirs and nothing of anyone else's", async () => {
  for (const [who, n] of [[ANN, "ann"], [BOB, "bob"]] as const) {
    await save(who, 0, [{ id: "s1" }]);
    await name(who, n);
  }
  await as(ANN, "select public.delete_account() as v");
  const left = await db.query("select user_id from auth.users union all select user_id from repcurve.profiles union all select user_id from repcurve.training union all select user_id from repcurve.sessions".replace("select user_id from auth", "select id as user_id from auth"));
  expect(left.rows).toEqual(Array(4).fill({ user_id: BOB }));
  // The old sign-in can't write anything back.
  await expect(save(ANN, 0, [{ id: "s1" }])).rejects.toThrow(/foreign key/);
});
