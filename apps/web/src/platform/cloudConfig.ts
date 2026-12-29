import { CHANNEL, IS_TEST, storageKey } from "./channel";
import { RUNTIME } from "./runtime";

/**
 * The Supabase projects behind accounts (docs/accounts.md). Both values are meant to be public: the
 * publishable key only lets the app ask, and the database decides what a signed-in person may see
 * (supabase/accounts.sql). Never put a secret or service_role key here.
 *
 * With null, that app has no accounts and nothing about them shows. "main" stays null until the App
 * Store's privacy answers, the privacy manifest and the privacy policy have been changed for accounts
 * (cloudConfig.test.ts checks the last two).
 */
export interface CloudConfig {
  url: string;
  key: string;
}
export const CLOUD: Record<"main" | "test", CloudConfig | null> = {
  main: null,
  test: null,
};

/** The project this app uses, or null. The claude.ai page never has accounts: it saves to Claude. */
export function cloudConfig(): CloudConfig | null {
  if (RUNTIME === "artifact") return null;
  if (IS_TEST) {
    // RepCurve Test can be pointed at another project on one device; the e2e tests use a pretend one.
    try {
      const c = JSON.parse(localStorage.getItem(storageKey("cloudConfig")) ?? "null") as CloudConfig | null;
      if (c && typeof c.url === "string" && typeof c.key === "string") return c;
    } catch {
      // the usual project
    }
  }
  return CLOUD[CHANNEL];
}
