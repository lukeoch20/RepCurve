import { generateKeyPairSync, verify } from "node:crypto";
import { afterEach, beforeAll, expect, test, vi } from "vitest";

/** Runs supabase/functions/unlink-apple as Supabase would, with pretend Apple and account servers. */
let handle: (r: Request) => Promise<Response>;
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const env: Record<string, string | undefined> = { SUPABASE_URL: "https://db.test", APPLE_TEAM_ID: "TEAM", APPLE_KEY_ID: "KEY", APPLE_KEY: pem };

beforeAll(async () => {
  vi.stubGlobal("Deno", { env: { get: (n: string) => env[n] }, serve: (fn: typeof handle) => (handle = fn) });
  // By URL, so the app's type check leaves the server's file alone.
  await import(/* @vite-ignore */ new URL("../../../../supabase/functions/unlink-apple/index.ts", import.meta.url).href);
});
afterEach(() => {
  env["APPLE_KEY"] = pem;
});

function servers(o: { signedIn?: boolean; code?: boolean } = {}) {
  const asked: { url: string; form: URLSearchParams | null }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: { body?: URLSearchParams }) => {
    asked.push({ url, form: init.body ?? null });
    if (url === "https://db.test/auth/v1/user") return new Response("{}", { status: o.signedIn === false ? 401 : 200 });
    if (url.endsWith("/auth/token")) return o.code === false ? new Response('{"error":"invalid_grant"}', { status: 400 }) : new Response('{"refresh_token":"rt"}');
    return new Response("");
  });
  return asked;
}
const ask = (body: unknown = { code: "c1" }) => handle(new Request("https://fn.test", { method: "POST", headers: { authorization: "Bearer x" }, body: JSON.stringify(body) }));

test("swaps the code and revokes the token, signed with our key", async () => {
  const asked = servers();
  expect((await ask()).status).toBe(200);
  expect(asked.map((a) => a.url)).toEqual(["https://db.test/auth/v1/user", "https://appleid.apple.com/auth/token", "https://appleid.apple.com/auth/revoke"]);
  expect(asked[1]!.form!.get("code")).toBe("c1");
  expect(Object.fromEntries(asked[2]!.form!)).toMatchObject({ client_id: "com.repcurve.app", token: "rt", token_type_hint: "refresh_token" });
  const [head, claims, signature] = asked[2]!.form!.get("client_secret")!.split(".") as [string, string, string];
  expect(JSON.parse(Buffer.from(head, "base64url").toString())).toEqual({ alg: "ES256", kid: "KEY" });
  expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({ iss: "TEAM", sub: "com.repcurve.app", aud: "https://appleid.apple.com" });
  expect(verify("sha256", Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))).toBe(true);
});

test("the key works pasted on one line, without its BEGIN and END lines", async () => {
  servers();
  env["APPLE_KEY"] = pem.replace(/-----[^-]+-----/g, "").replace(/\s/g, "");
  expect((await ask()).status).toBe(200);
});

test("asks Apple nothing for a stranger, and says when Apple refuses", async () => {
  const asked = servers({ signedIn: false });
  expect((await ask()).status).toBe(401);
  expect(asked).toHaveLength(1);
  servers();
  expect((await ask({})).status).toBe(400);
  servers({ code: false });
  const refused = await ask();
  expect(refused.status).toBe(502);
  expect(await refused.text()).toContain("invalid_grant");
});
