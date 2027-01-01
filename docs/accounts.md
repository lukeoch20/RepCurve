# Accounts

Accounts: an email and a copy of the person's training in a Supabase database, so
signing in with the same email after a reinstall or on a new phone brings everything back.

**State.** Built. RepCurve Test uses the Supabase project "RepCurve Accounts"; the real app stays off until `CLOUD.main` in
`apps/web/src/platform/cloudConfig.ts` is filled in. Luke wants them in version 1.0, before it's submitted.

## How it works

- **The phone comes first.** Every change is saved on the phone as before, then copied to the account a few
  seconds later. If the database is asleep or unreachable, nothing in the app waits for it; the copy is
  retried each minute while the app is open, when it's opened again and when the connection returns.
- **Signing in** is with Apple, Google or a code sent to the email. There is no password to forget or leak.
  Apple and Google are in the iPhone app only. On the web they'd need a second setup, and Apple's a secret renewed
  every six months, so the web app shows just the email.
- **One account for one email.** Supabase puts a new sign-in with the same confirmed email in the same account. Apple's Hide My
  Email gives a different address, so that's a separate account; the opening page asks people to use the same button as last time,
  and "Your new account", which only someone new sees, offers the way back.
- **Agreeing to the storage** happens on "Your new account". Nothing is copied up before that. An account with
  training in it means they agreed earlier, so nobody is asked twice.
- **No usernames** since January 2027: nothing in the app used them. The database still has the table and its two functions, unused
  and empty for new accounts.
- **Two copies that differ.** If one side holds every workout the other has, the fuller one is used. If each
  has workouts the other lacks, the person chooses, and nothing changes until they do.
- **If the database loses its data,** each phone that is still signed in fills it again. The free plan has
  no automatic backups, so this is the safety net; someone who has also deleted the app would lose theirs.
- **Not copied:** a workout under way (it goes up once finished), body weight read from Apple Health, the
  answers to the health questions for new lifters 65+ (asked again after a reinstall), the error log, the look and other small per-phone preferences.
- **Access.** `supabase/accounts.sql` keeps the tables out of the web API. The app can only call six functions,
  each limited to the signed-in person's own rows. `apps/web/src/cloud/schema.test.ts` runs that file on a
  real Postgres and checks this.

Code: `apps/web/src/cloud/` (`api.ts` talks to the server, `sync.ts` decides what to copy, `useAccount.ts`
joins it to the app) and `apps/web/src/ui/Account.tsx`.

## Setting up the project

1. At supabase.com, create an account and a new project on the **Free** plan, in a US region. Keep the database
   password somewhere safe; the app doesn't need it.
2. **SQL Editor:** paste all of `supabase/accounts.sql` and press Run.
3. **Email sender.** Supabase's own sender only writes to the project's team, about two emails an hour, so real users
   need another one. We use Resend on our own domain (bought at Cloudflare): free for 100 emails a day and 3,000 a
   month, after which sending fails until the next day. In Resend, add the domain, let it add the DNS records through "Sign in to Cloudflare",
   and create an API key with sending access. In Supabase, Authentication → Email → SMTP Settings: host
   `smtp.resend.com`, port 465, username `resend`, password the API key, sender `login@` the domain. Then raise
   Authentication → Rate Limits → emails to 100 an hour.
4. **Email templates** (Authentication → Emails): in both **Confirm sign up** (new people) and **Magic link or OTP**
   (returning people), replace the link with the code:
   `<p>Your RepCurve code is <b>{{ .Token }}</b>. If you didn't ask for it, ignore this email.</p>`
5. From the project's API settings, copy the **Project URL** and the **publishable key** into `cloudConfig.ts`,
   under `test` first. Both are public. The secret key and the database password never go in the app or the repo.
6. Try it in RepCurve Test: sign up, log a workout, delete the app's data, sign in again.

A free project pauses after about a week with nobody using it and has to be woken from its dashboard. Until
then sign-in fails with a "can't reach the account server" message and phones keep saving locally.

## Setting up Apple and Google

The app gets a signed token from Apple or Google (`RepCurveSignInPlugin.swift`) and Supabase checks it. Nothing here is secret except
the Apple key. Do Apple's step 1 **before** building the app: a build that uses Sign in with Apple can't be signed without it.

**Apple** (developer.apple.com/account → Certificates, Identifiers & Profiles)

1. Identifiers → `com.repcurve.app` → tick **Sign In with Apple** → Save → Confirm.
2. Keys → + → name it `RepCurve sign in` (no hyphen, Apple refuses it) → tick **Sign In with Apple** → Configure → primary App ID `com.repcurve.app` → Save →
   Continue → Register → Download. Apple gives the .p8 file once. Note the Key ID.
3. Supabase → Authentication → Sign In / Providers → Apple: turn on, Client IDs `com.repcurve.app`, leave the secret empty, Save.
4. Supabase → Edge Functions → deploy a new function through the editor, named `unlink-apple`, with all of
   `supabase/functions/unlink-apple/index.ts`. Turn its JWT verification off: the function checks the sign-in itself.
5. Supabase → Edge Functions → Secrets: `APPLE_TEAM_ID`, `APPLE_KEY_ID`, and `APPLE_KEY` (all the text in the .p8 file).

Steps 2, 4 and 5 are for deleting an account: Apple asks apps to end their access to the person's Apple Account then. If
that part fails, the account is still deleted and the app says how to finish it in iPhone Settings.

**Google** (console.cloud.google.com, any Google account, free)

1. Make a project named `RepCurve`, then open Google Auth Platform → Get started: app name `RepCurve`, your support email, audience
   **External**, your contact email.
2. Branding: home page `https://lukeoch20.github.io/RepCurve/`, privacy policy `https://lukeoch20.github.io/RepCurve/privacy.html`,
   authorized domain `lukeoch20.github.io`, Save. Then Audience → **Publish app**. While it's in testing, only people on a list can sign in. The app asks only for the email.
3. Clients → Create client → type **iOS**, bundle ID `com.repcurve.app` → Create. Copy the client ID, which ends in
   `.apps.googleusercontent.com`. It's public.
4. Supabase → Authentication → Sign In / Providers → Google: turn on, paste it under Client IDs, leave "Skip nonce checks" **off**, Save.
   If it insists on a client secret, type `unused`: this sign-in never uses one.
5. Put the client ID in `cloudConfig.ts` as `google`.

`curl <project URL>/auth/v1/settings -H "apikey: <publishable key>"` shows whether `apple` and `google` are on.

## The account screen

`ACCOUNT_REQUIRED` in `cloudConfig.ts`: with true nobody uses the app without an account; with false, sign-up still
comes first but has "Not now". Apple's guideline 5.1.1(v) says to let people use an app without a login when it has no
significant account-based features, so a required account may be turned down in review; this is the line to change.
Someone already signed in is never locked out by the server: not when it's down, and not when it ends their sign-in.

## Apple's reviewer

A reviewer can't open an emailed code. In Supabase, Authentication → Users → Add user: an email of ours, a password of
8 to 10 **digits**, and auto-confirm on. Put the email in `cloudConfig.ts` as `demo`. The password goes only in App
Store Connect. The app signs that one email in with it, and the review notes say so.

## Switching it on in the real app

1. Fill in `CLOUD.main` in `cloudConfig.ts`, with `apple` and `google` as in `test`.
2. The privacy policy, support page, privacy manifest, `privacy-answers.md` and `review-notes.md` already describe accounts. They
   go live with the same merge to `main`; publish the App Privacy answers in App Store Connect with the build that has accounts.
3. If `ACCOUNT_REQUIRED` is false, say in the review notes that "Not now" skips the account, and set "Sign-in required" to match.
4. Check that a code reaches an address outside the project's team.
