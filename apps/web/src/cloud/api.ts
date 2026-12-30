/**
 * What the app asks of the account server: sign-in by emailed code, Apple or Google, the username, and the saved copy
 * of the training (supabase/accounts.sql). The Supabase library loads only when it's first needed,
 * and isn't in the claude.ai page at all.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Core, SessionRecord } from "../model/types";
import { storageKey } from "../platform/channel";
import type { CloudConfig } from "../platform/cloudConfig";
import { askProvider, type Provider, type Proof } from "../platform/providerSignIn";

declare const __RUNTIME__: "pwa" | "artifact" | "ios";

export interface CloudCopy {
  rev: number;
  core: unknown;
  sessions: unknown[];
}
export type NameResult = "ok" | "taken" | "reserved" | "invalid";
export interface Person {
  id: string;
  /** From Apple this can be a private address that forwards to theirs. */
  email: string;
  /** How they signed in on this phone. Missing for sign-ins from before Apple and Google. */
  way?: "email" | Provider;
}

/**
 * Why a request failed. offline: no answer, which includes a sleeping database. signedOut: the
 * sign-in isn't valid any more. code: the emailed code is wrong or too old. wait: too many tries.
 * cancelled: the person closed Apple's or Google's sign-in. provider: that sign-in didn't work.
 */
export type CloudProblem = "offline" | "signedOut" | "code" | "wait" | "email" | "cancelled" | "provider" | "other";
export class CloudError extends Error {
  constructor(public problem: CloudProblem, detail = "") {
    super(`${problem}${detail ? `: ${detail}` : ""}`);
  }
}

export interface CloudApi {
  sendCode(email: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<Person>;
  signInWith(provider: Provider): Promise<Person>;
  signOut(): Promise<void>;
  username(): Promise<string | null>;
  setUsername(name: string): Promise<NameResult>;
  rev(): Promise<number>;
  load(): Promise<CloudCopy | null>;
  /** The new revision, or null when another phone saved since `expected`. */
  save(expected: number, core: Core, sessions: SessionRecord[], replace: boolean): Promise<number | null>;
  /** `appleLeft`: the account is gone, but RepCurve is still listed in the person's Apple Account. */
  deleteAccount(): Promise<{ appleLeft: boolean }>;
}

/** Longer than any normal answer: a request that hangs counts as no connection. */
const TIMEOUT_MS = 30_000;

interface Failure {
  message?: string;
  status?: number | undefined;
  code?: string | undefined;
  name?: string;
}
export function problemOf(e: Failure, status = e.status): CloudProblem {
  const { code = "", message = "", name = "" } = e;
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || status === 429) return "wait";
  if (code === "otp_expired" || code === "invalid_credentials") return "code";
  if (code === "email_address_invalid" || code === "email_address_not_authorized" || code === "validation_failed") return "email";
  if (name === "AuthSessionMissingError" || ["refresh_token_not_found", "refresh_token_already_used", "session_not_found", "session_expired", "user_not_found", "bad_jwt", "28000", "23503", "PGRST301", "PGRST303"].includes(code) || status === 401) return "signedOut";
  if (name === "AuthRetryableFetchError" || !status || status >= 500 || /fetch|network|load failed|abort|timed? ?out/i.test(message)) return "offline";
  return "other";
}

export function supabaseApi(config: CloudConfig): CloudApi {
  let made: Promise<SupabaseClient> | null = null;
  const client = (): Promise<SupabaseClient> => {
    if (typeof __RUNTIME__ === "undefined" || __RUNTIME__ === "artifact") return Promise.reject(new CloudError("other", "no accounts here"));
    made ??= import("@supabase/supabase-js").then(({ createClient }) =>
      createClient(config.url, config.key, {
        auth: { storageKey: storageKey("signin"), persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
        global: {
          fetch: (input, init) => {
            const stop = new AbortController();
            const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
            return fetch(input, { ...init, signal: stop.signal }).finally(() => clearTimeout(timer));
          },
        },
      }),
    );
    // A failed download of the library is tried again next time.
    made.catch(() => (made = null));
    return made.catch(() => Promise.reject(new CloudError("offline", "library")));
  };
  const fail = (e: Failure, status?: number): never => {
    throw new CloudError(problemOf(e, status ?? e.status), e.message);
  };
  const call = async <T,>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
    const c = await client();
    // Without a sign-in the request would go out as a stranger's, and be refused less clearly.
    const { data: s, error: lost } = await c.auth.getSession();
    if (lost) fail(lost);
    if (!s.session) throw new CloudError("signedOut");
    const { data, error, status } = await c.rpc(fn, args);
    if (error) fail(error, status);
    return data as T;
  };
  const ask = async (p: Provider): Promise<Proof> => {
    try {
      return await askProvider(p);
    } catch (e) {
      const { code, message } = e as { code?: string; message?: string };
      throw new CloudError(code === "cancelled" || code === "offline" ? code : "provider", message);
    }
  };
  /** Apple's rule for deleting an account. Needs a fresh yes from the person; true when it worked. */
  const unlinkApple = async (c: SupabaseClient): Promise<boolean> => {
    try {
      const { code } = await ask("apple");
      if (!code) return false;
      const { error } = await c.functions.invoke("unlink-apple", { body: { code } });
      return !error;
    } catch (e) {
      // Closing Apple's sheet means not now. Anything else mustn't keep someone from deleting their account.
      if (e instanceof CloudError && e.problem === "cancelled") throw e;
      return false;
    }
  };
  return {
    async sendCode(email) {
      if (email === config.demo) return;
      const { error } = await (await client()).auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
      if (error) fail(error);
    },
    async verifyCode(email, token) {
      const { auth } = await client();
      const { data, error } = email === config.demo ? await auth.signInWithPassword({ email, password: token }) : await auth.verifyOtp({ email, token, type: "email" });
      if (error) fail(error);
      if (!data.user || !data.session) throw new CloudError("code");
      return { id: data.user.id, email: data.user.email ?? email, way: "email" };
    },
    async signInWith(provider) {
      const c = await client();
      const { token, nonce } = await ask(provider);
      const { data, error } = await c.auth.signInWithIdToken({ provider, token, nonce });
      if (error) {
        const problem = problemOf(error);
        throw new CloudError(problem === "offline" || problem === "wait" ? problem : "provider", error.message);
      }
      return { id: data.user.id, email: data.user.email ?? "", way: provider };
    },
    async signOut() {
      // This phone only; the sign-in stored here goes even when the server can't be reached.
      await (await client()).auth.signOut({ scope: "local" });
    },
    username: () => call("my_username"),
    setUsername: (p_username) => call("set_username", { p_username }),
    rev: async () => Number(await call("training_rev")),
    load: () => call("load_training"),
    save: async (p_expected, p_core, p_sessions, p_replace) => {
      const rev = await call<number | null>("save_training", { p_expected, p_core, p_sessions, p_replace });
      return rev === null ? null : Number(rev);
    },
    async deleteAccount() {
      const c = await client();
      const { data } = await c.auth.getSession();
      const used = (data.session?.user.app_metadata["providers"] ?? []) as string[];
      const unlinked = !used.includes("apple") || (await unlinkApple(c));
      await call("delete_account");
      return { appleLeft: !unlinked };
    },
  };
}
