import { CHANNEL, storageKey } from "./channel";
import { IS_NATIVE, RUNTIME } from "./runtime";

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
  /**
   * Email of the account Apple's reviewer signs in with. It has a fixed code instead of an emailed one:
   * its password in Supabase, which is in App Store Connect and never in this public repo.
   */
  demo?: string;
  /**
   * The iPhone app offers Sign in with Apple. Apple must be on in Supabase, and the capability on for
   * the app's ID at Apple (docs/accounts.md).
   */
  apple?: boolean;
  /**
   * The iPhone app offers Google, with this client ID from Google Cloud (public; an iPhone client has no
   * secret). Only together with `apple`: App Store guideline 4.8 asks for a private option beside it.
   */
  google?: string;
  /** Overrides ACCOUNT_REQUIRED, for tests. */
  required?: boolean;
  /** Tests only: offer Apple and Google in a browser, and answer with this instead of asking them. */
  pretend?: "ok" | "cancelled";
}

/**
 * Whether the app can't be used without an account (Luke, 29 Dec 2026). With false, sign-up still comes
 * first but has "Not now". Apple's guideline 5.1.1(v) asks for a way in without one when an app has no
 * significant account-based features, so this is the one line to change if review turns it down.
 */
export const ACCOUNT_REQUIRED = true;
export const CLOUD: Record<"main" | "test", CloudConfig | null> = {
  main: null,
  // The "RepCurve Accounts" project.
  test: { url: "https://fcicdfahemgcvqacfudh.supabase.co", key: "sb_publishable_CjHhP2DGGvjXPSVwHecGiQ_Hn6qKD16", apple: true, google: "104201870548-55fc55cljqk1gm825cas2m4tlk6jlt9e.apps.googleusercontent.com" },
};

/** The project this app uses, or null. The claude.ai page never has accounts: it saves to Claude. */
export function cloudConfig(): CloudConfig | null {
  if (RUNTIME === "artifact") return null;
  if (!IS_NATIVE) {
    // In a browser, the e2e tests use a pretend project, or none ("off").
    try {
      const c = JSON.parse(localStorage.getItem(storageKey("cloudConfig")) ?? "null") as CloudConfig | "off" | null;
      if (c === "off") return null;
      if (c && typeof c.url === "string" && typeof c.key === "string") return c;
    } catch {
      // the usual project
    }
  }
  return CLOUD[CHANNEL];
}
