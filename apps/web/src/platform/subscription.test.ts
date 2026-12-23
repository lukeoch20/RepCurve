import { describe, expect, it } from "vitest";
import { SUBSCRIPTION_ENABLED, decideAccess, offerWords, priceWords, statusWords, trialWords } from "./subscription";

const NOW = Date.UTC(2027, 0, 10);
const DAY = 86_400_000;

describe("decideAccess", () => {
  const base = { enabled: true, native: true, pluginAvailable: true, status: null, cached: null, now: NOW };

  it("is open everywhere while the subscription is switched off (the free launch)", () => {
    expect(SUBSCRIPTION_ENABLED).toBe(false);
    const { enabled: _, ...withDefault } = base;
    expect(decideAccess({ ...withDefault, status: { active: false } })).toBe("open");
    expect(decideAccess({ ...base, enabled: false, status: { active: false } })).toBe("open");
  });

  it("keeps every build but the App Store app free", () => {
    expect(decideAccess({ ...base, native: false, status: { active: false } })).toBe("open");
  });

  it("stays open when the build has no subscription plugin", () => {
    expect(decideAccess({ ...base, pluginAvailable: false })).toBe("open");
  });

  it("opens for an active subscription, trial or code", () => {
    expect(decideAccess({ ...base, status: { active: true, offer: "trial", expiresAt: NOW + 3 * DAY } })).toBe("open");
    expect(decideAccess({ ...base, status: { active: true, offer: "code", expiresAt: NOW + 300 * DAY } })).toBe("open");
  });

  it("shows the paywall when StoreKit says not subscribed or expired", () => {
    expect(decideAccess({ ...base, status: { active: false } })).toBe("paywall");
    expect(decideAccess({ ...base, status: { active: true, expiresAt: NOW - 1 } })).toBe("paywall");
  });

  it("trusts StoreKit over the cache", () => {
    expect(decideAccess({ ...base, status: { active: false }, cached: { active: true, expiresAt: NOW + DAY, checkedAt: NOW - DAY } })).toBe("paywall");
  });

  it("uses an unexpired cached answer until StoreKit replies, and waits otherwise", () => {
    expect(decideAccess({ ...base, cached: { active: true, expiresAt: NOW + DAY, checkedAt: NOW - DAY } })).toBe("open");
    expect(decideAccess({ ...base, cached: { active: true, expiresAt: NOW - DAY, checkedAt: NOW - 30 * DAY } })).toBe("checking");
    expect(decideAccess({ ...base, cached: { active: false, checkedAt: NOW } })).toBe("checking");
    expect(decideAccess({ ...base, pluginAvailable: null })).toBe("checking");
  });
});

describe("offer wording", () => {
  it("names the trial and the price after it together", () => {
    const w = offerWords({ found: true, displayPrice: "$4.99", periodUnit: "month", periodValue: 1, trialEligible: true, trialDays: 14 });
    expect(w.button).toBe("Start 2 weeks free");
    expect(w.headline).toBe("2 weeks free, then $4.99/month");
    expect(w.terms).toMatch(/^2 weeks free, then \$4\.99\/month\. Renews automatically/);
  });

  it("drops the trial for someone who already had it", () => {
    const w = offerWords({ found: true, displayPrice: "4,99 €", periodUnit: "month", periodValue: 1, trialEligible: false, trialDays: 14 });
    expect(w.button).toBe("Subscribe for 4,99 €/month");
    expect(w.terms).not.toMatch(/free/);
  });

  it("falls back to the configured product before StoreKit answers", () => {
    expect(offerWords(null).button).toBe("Start 2 weeks free");
    expect(priceWords(null)).toBe("$4.99/month");
  });

  it("says trial lengths in words", () => {
    expect(trialWords(14)).toBe("2 weeks");
    expect(trialWords(7)).toBe("1 week");
    expect(trialWords(3)).toBe("3 days");
    expect(trialWords(30)).toBe("1 month");
  });
});

describe("statusWords", () => {
  it("describes each kind of access", () => {
    expect(statusWords(null, NOW)).toBe("Not subscribed.");
    expect(statusWords({ active: true, offer: "paid", expiresAt: NOW + 10 * DAY, willRenew: true }, NOW)).toMatch(/^RepCurve Pro, renews /);
    expect(statusWords({ active: true, offer: "paid", expiresAt: NOW + 10 * DAY, willRenew: false }, NOW)).toMatch(/^RepCurve Pro, ends /);
    expect(statusWords({ active: true, offer: "trial", expiresAt: NOW + 10 * DAY, willRenew: true }, NOW)).toMatch(/^Free trial until .*, then \$4\.99\/month unless you cancel\.$/);
    expect(statusWords({ active: true, offer: "code", expiresAt: NOW + 200 * DAY, willRenew: true }, NOW)).toMatch(/^RepCurve Pro, from a code until /);
  });
});
