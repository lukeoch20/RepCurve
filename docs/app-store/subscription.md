# RepCurve Pro: subscription setup (switched off for launch)

> **Not used for 1.0.** On 20 Dec 2026 Luke decided to launch free, as an individual, in the
> United States only. The subscription code stays in the repo, switched off, so it can return later. To turn it
> back on you'd need the Paid Applications agreement, banking and tax forms, EU trader details if
> the EU is added, and the steps below. Everything below describes that later setup.

**What Luke decided (18 Dec 2026):** $4.99 a month, a 2-week free trial for anyone new, and a way
to give it to friends for free.

**How the app does it:** StoreKit 2 only, in RepCurve's own Swift plugin
(`ios/App/App/Plugins/RepCurveStorePlugin.swift`). No server, no RevenueCat, no account: Apple
signs each transaction and StoreKit checks it on the phone, offline too. That keeps App Privacy
at "Data Not Collected". The web app and the claude.ai page stay free.

**What's behind the paywall:** starting a workout or a mobility session. Setup, the plan,
history, progress, settings and backups stay open without Pro, and a workout already under way
always finishes. Logic: `apps/web/src/platform/subscription.ts`; screens: `apps/web/src/ui/Pro.tsx`.

## 1. Paid Applications agreement

App Store Connect → Business: sign the Paid Applications agreement and add banking and tax
details. Subscriptions can't be tested in TestFlight or sold until it's active.

## 2. The subscription

App Store Connect → the app → Monetization → Subscriptions:

1. **Subscription group:** reference name `RepCurve Pro`. Localization (English U.S.): display name `RepCurve Pro`.
2. **Subscription** in that group:
   - Reference name: `RepCurve Pro Monthly`
   - Product ID: `com.repcurve.app.pro.monthly` (must match the Swift plugin and `subscription.ts`)
   - Duration: 1 month
   - Price: $4.99 (USD), and let Apple set the other countries
   - Localization: display name `RepCurve Pro`, description `Every workout, your plan and progress tracking.`
   - Review screenshot: a screenshot of the paywall (Settings → Subscription → See RepCurve Pro)
   - Family Sharing: off for now. Turning it on lets up to five family members use one subscription; it can't be turned off again later.
3. **Introductory offer:** Subscription prices → + → Create introductory offer → all countries →
   Free → 2 weeks. Apple only gives it to people who never subscribed in this group, once per Apple Account.
4. On the 1.0 version page, under In-App Purchases and Subscriptions, add `RepCurve Pro Monthly` so
   it's reviewed with the app. The first subscription must be submitted with an app version.

## 3. Free for friends: offer codes

Apple doesn't allow unlocking paid features with your own codes (guideline 3.1.1), so friends get
Apple's **offer codes**. They redeem in RepCurve (Settings → Subscription → Redeem a code), from a
link, or in the App Store (account → Redeem Gift Card or Code).

Subscription → Offer Codes → + :

- Reference name `Friends - 1 year free`, customer eligibility: new, expired and existing
  subscribers, price: Free, duration: 1 year (the longest free duration offered when creating the offer).
- Then either:
  - **One-time-use codes** (best for friends): generate a batch (500 minimum) and hand out one code
    per friend. Each works once. Codes expire up to 6 months after you create them, so unused ones
    need regenerating.
  - **Custom code** like `REPCURVEFRIENDS`: one code anyone can type, with a redemption limit you set
    (e.g. 25). Easier to share, but it spreads if a friend passes it on.

What friends see: Apple shows the free year, then $4.99/month, and they need an Apple Account
with a payment method on file. Codes can take up to an hour to work after you create them.
Free still means renewing: after the free year the subscription renews at $4.99 unless they
cancel, so tell them to cancel (or give them a new code before it ends; an expired subscriber
can redeem a new offer). There's no Apple mechanism for "free forever" on a subscription.

TestFlight testers never pay: purchases there use a sandbox and renew quickly, so a TestFlight
beta is another way to give friends the app free, for 90 days per build.

## 4. Testing

- **In Xcode, no account needed:** Product → Scheme → Edit Scheme → Run → Options → StoreKit
  Configuration → `RepCurve.storekit` (in `ios/App`). It mirrors the product above, with the
  2-week trial and a `Friends - 1 year free` code offer. Debug → StoreKit → Manage Transactions
  lets you expire, refund or renew. Set the scheme back to "None" before archiving.
- **Sandbox:** App Store Connect → Users and Access → Sandbox → add a tester; sign in on the
  phone in Settings → Developer → Sandbox Apple Account. Monthly renewals take 5 minutes there.
- Check each: start trial, cancel in Manage subscription, Restore purchases on a second phone,
  redeem a sandbox offer code, Ask to Buy (pending), refund (the app locks again), offline launch
  with an active subscription (stays open).

## Unverified here

The Swift plugin was written and reviewed in the cloud but has not been compiled. Build it in
Xcode first; any compile errors will be small API-signature fixes in `RepCurveStorePlugin.swift`.
