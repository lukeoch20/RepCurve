/**
 * Ends RepCurve's access to someone's Apple Account when they delete theirs, as Apple asks of apps with
 * Sign in with Apple. A Supabase Edge Function, because it signs with a private key the app can't hold.
 *
 * The app asks Apple for a fresh one-time code and posts { code } here with the person's sign-in. The
 * code is swapped for a token, which is revoked. Nothing is stored or logged about the person.
 *
 * Paste the whole file into Supabase > Edge Functions as "unlink-apple", with "Verify JWT" off: the
 * check below does that job. Secrets it needs: APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_KEY (the .p8 text).
 */
declare const Deno: { env: { get(name: string): string | undefined }; serve(fn: (r: Request) => Promise<Response>): void };

const APP_ID = "com.repcurve.app";
const APPLE = "https://appleid.apple.com";
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
  "access-control-allow-methods": "POST",
  "content-type": "application/json",
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });

const b64url = (data: Uint8Array | string): string =>
  btoa(typeof data === "string" ? data : String.fromCharCode(...data)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** What Apple takes as our password: a note that we're this app, signed with our key, good for 5 minutes. */
async function clientSecret(team: string, keyId: string, pem: string): Promise<string> {
  // The key survives being pasted with or without its BEGIN/END lines and line breaks.
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\\n|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const text = `${b64url(JSON.stringify({ alg: "ES256", kid: keyId }))}.${b64url(JSON.stringify({ iss: team, iat: now, exp: now + 300, aud: APPLE, sub: APP_ID }))}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(text));
  return `${text}.${b64url(new Uint8Array(signature))}`;
}

const post = (path: string, form: Record<string, string>) => fetch(`${APPLE}${path}`, { method: "POST", body: new URLSearchParams(form) });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return reply(405, { error: "post only" });
  try {
    // Only for someone signed in to RepCurve: ask the account server whose sign-in this is.
    const who = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
      headers: { authorization: request.headers.get("authorization") ?? "", apikey: request.headers.get("apikey") ?? "" },
    });
    if (!who.ok) return reply(401, { error: "not signed in" });

    const { code } = (await request.json().catch(() => ({}))) as { code?: unknown };
    if (typeof code !== "string" || !code) return reply(400, { error: "no code" });

    const [team, keyId, pem] = ["APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_KEY"].map((n) => Deno.env.get(n)?.trim());
    if (!team || !keyId || !pem) return reply(500, { error: "Apple secrets missing" });
    const us = { client_id: APP_ID, client_secret: await clientSecret(team, keyId, pem) };

    const swapped = await post("/auth/token", { ...us, code, grant_type: "authorization_code" });
    const answer = (await swapped.json().catch(() => ({}))) as { refresh_token?: string; error?: string };
    // Apple's word for what's wrong (e.g. invalid_client: the key or its ID), never the person's details.
    if (!swapped.ok || !answer.refresh_token) return reply(502, { error: `Apple refused the code: ${answer.error ?? swapped.status}` });
    const revoked = await post("/auth/revoke", { ...us, token: answer.refresh_token, token_type_hint: "refresh_token" });
    return revoked.ok ? reply(200, { unlinked: true }) : reply(502, { error: `Apple didn't revoke: ${revoked.status}` });
  } catch (e) {
    return reply(500, { error: e instanceof Error ? e.name : "failed" });
  }
});
