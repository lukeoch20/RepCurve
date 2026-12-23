/**
 * RepCurve Pro, the App Store app's subscription: $4.99 a month, the first two weeks free for
 * anyone new, and offer codes (Apple's) for friends. The web app and the claude.ai page stay free.
 *
 * What it gates: starting a new workout. Without Pro, the person can still set up their plan,
 * see their history and progress, change settings, and save a backup, so their data never
 * hangs on a payment. A workout already under way always finishes.
 *
 * StoreKit keeps signed entitlements on the phone, so the check works offline. The last
 * answer is cached here too, so a slow StoreKit start doesn't flash the paywall.
 */
import { storageKey } from "./channel";
import { storeKit, type StoreProduct, type StoreStatus } from "./native";
import { IS_NATIVE } from "./runtime";

/**
 * Off for launch (Luke, 20 Dec 2026): the App Store app ships free, so nothing is ever locked
 * and no subscription screens show. Everything below stays so it can be switched back on later;
 * turning it on again also needs the Paid Apps agreement, banking, tax and the EU trader steps.
 */
export const SUBSCRIPTION_ENABLED = false;

export const PRODUCT_ID = "com.repcurve.app.pro.monthly";
/** Shown before StoreKit answers, and if it can't: the US price and trial the product is set up with. */
export const FALLBACK_PRICE = "$4.99";
export const FALLBACK_TRIAL_DAYS = 14;

/** Apple's standard licence, which the listing and the paywall link as the Terms of Use. */
export const TERMS_URL = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";
export const PRIVACY_URL = "https://lukeoch20.github.io/RepCurve/privacy.html";
export const SUPPORT_URL = "https://lukeoch20.github.io/RepCurve/support.html";

/** "open": everything works. "paywall": new workouts need Pro. "checking": not known yet. */
export type Access = "open" | "paywall" | "checking";

export interface CachedStatus {
  active: boolean;
  expiresAt?: number;
  checkedAt: number;
}

/**
 * Whether the person can start a workout.
 * - While the subscription is switched off, everything is open everywhere.
 * - Every build but the App Store app is free.
 * - In the app, StoreKit's answer wins; until it comes, a cached "active" that hasn't expired
 *   keeps the app open, and anything else waits (never a flash of the paywall for a subscriber).
 * - If the subscription plugin isn't in the build at all (an old Xcode project), stay open
 *   rather than lock people out of a build that can't sell anything.
 */
export function decideAccess(o: {
  /** Defaults to SUBSCRIPTION_ENABLED. */
  enabled?: boolean;
  native: boolean;
  pluginAvailable: boolean | null;
  status: StoreStatus | null;
  cached: CachedStatus | null;
  now: number;
}): Access {
  if (!(o.enabled ?? SUBSCRIPTION_ENABLED)) return "open";
  if (!o.native) return "open";
  if (o.pluginAvailable === false) return "open";
  if (o.status) {
    if (!o.status.active) return "paywall";
    return o.status.expiresAt === undefined || o.status.expiresAt > o.now ? "open" : "paywall";
  }
  if (o.cached?.active && (o.cached.expiresAt === undefined || o.cached.expiresAt > o.now)) return "open";
  return "checking";
}

/** "2 weeks", "1 month", "7 days": a trial length in words. */
export function trialWords(days: number): string {
  if (days > 0 && days % 7 === 0 && days < 28) return days === 7 ? "1 week" : `${days / 7} weeks`;
  if (days === 30 || days === 31) return "1 month";
  return days === 1 ? "1 day" : `${days} days`;
}

/** "$4.99/month" from what StoreKit reports, falling back to the product as set up. */
export function priceWords(p: StoreProduct | null): string {
  const price = p?.displayPrice ?? FALLBACK_PRICE;
  const unit = p?.periodUnit ?? "month";
  const n = p?.periodValue ?? 1;
  return n === 1 ? `${price}/${unit}` : `${price} every ${n} ${unit}s`;
}

/**
 * The words on the buy button and the line under it. Apple wants the price after any free
 * period to be the clearest number on the screen, so the trial is never shown alone.
 */
export function offerWords(p: StoreProduct | null): { headline: string; button: string; terms: string } {
  const price = priceWords(p);
  // Before StoreKit answers, assume the trial: it's what most people see, and the terms line
  // corrects itself as soon as the product loads.
  const days = p ? (p.trialEligible ? (p.trialDays ?? 0) : 0) : FALLBACK_TRIAL_DAYS;
  if (days > 0) {
    return {
      headline: `${trialWords(days)} free, then ${price}`,
      button: `Start ${trialWords(days)} free`,
      terms: `${trialWords(days)} free, then ${price}. Renews automatically until you cancel; cancel any time in Settings → your name → Subscriptions, at least a day before the trial ends to pay nothing.`,
    };
  }
  return {
    headline: price,
    button: `Subscribe for ${price}`,
    terms: `${price}. Renews automatically each month until you cancel; cancel any time in Settings → your name → Subscriptions, at least a day before it renews.`,
  };
}

/** One line for Settings: what the person has now. */
export function statusWords(s: StoreStatus | null, now: number): string {
  if (!s || !s.active) return "Not subscribed.";
  const until = s.expiresAt ? new Date(s.expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: s.expiresAt - now > 300 * 86_400_000 ? "numeric" : undefined }) : null;
  const what = s.offer === "trial" ? "Free trial" : s.offer === "code" ? "RepCurve Pro, from a code" : "RepCurve Pro";
  if (!until) return `${what}.`;
  if (s.willRenew === false) return `${what}, ends ${until}.`;
  return s.offer === "paid" || s.offer === undefined ? `${what}, renews ${until}.` : `${what} until ${until}, then ${FALLBACK_PRICE}/month unless you cancel.`;
}

// ---- Cache --------------------------------------------------------------------------------

const KEY = storageKey("pro");

export function readCache(): CachedStatus | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as CachedStatus | null;
    return v && typeof v.active === "boolean" ? v : null;
  } catch {
    return null;
  }
}

export function writeCache(s: StoreStatus, now: number): void {
  try {
    const v: CachedStatus = { active: s.active, checkedAt: now, ...(s.expiresAt !== undefined ? { expiresAt: s.expiresAt } : {}) };
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    // a convenience only: StoreKit is the record
  }
}

// ---- Live status ----------------------------------------------------------------------------

type Listener = (s: StoreStatus) => void;
const listeners = new Set<Listener>();
let started = false;
let last: StoreStatus | null = null;

/** Tells every screen about a new status, and remembers it. */
export function publishStatus(s: StoreStatus): void {
  last = s;
  writeCache(s, Date.now());
  for (const fn of listeners) fn(s);
}

/** Subscribes to status changes; the first call also asks StoreKit and listens for renewals. */
export function onStatus(fn: Listener): () => void {
  listeners.add(fn);
  // A screen opened later gets the latest answer straight away.
  if (last) fn(last);
  if (IS_NATIVE && !started) {
    started = true;
    void (async () => {
      const p = await storeKit();
      if (!p) return;
      try {
        await p.addListener("statusChanged", publishStatus);
      } catch {
        // no live updates; the next launch or "Restore purchases" still sees them
      }
      try {
        publishStatus(await p.status());
      } catch {
        // StoreKit unavailable: stay on the cached answer
      }
    })();
  }
  return () => listeners.delete(fn);
}

/** Whether the subscription plugin is in this build (false on the web, and in an old Xcode project). */
export async function storeAvailable(): Promise<boolean> {
  return IS_NATIVE && (await storeKit()) !== null;
}
