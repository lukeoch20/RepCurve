# Accounts

Optional accounts: an email, a username and a copy of the person's training in a Supabase database, so
signing in with the same email after a reinstall or on a new phone brings everything back. The app works
the same without one.

**State.** Built, and switched off in both apps until `apps/web/src/platform/cloudConfig.ts` has a
project in it. Version 1.0 on the App Store has no accounts.

## How it works

- **The phone comes first.** Every change is saved on the phone as before, then copied to the account a few
  seconds later. If the database is asleep or unreachable, nothing in the app waits for it; the copy is
  retried each minute while the app is open, when it's opened again and when the connection returns.
- **Signing in** is by a code sent to the email. There is no password to forget or leak.
- **Two copies that differ.** If one side holds every workout the other has, the fuller one is used. If each
  has workouts the other lacks, the person chooses, and nothing changes until they do.
- **If the database loses its data,** each phone that is still signed in fills it again. The free plan has
  no automatic backups, so this is the safety net; someone who has also deleted the app would lose theirs.
- **Not copied:** a workout under way (it goes up once finished), body weight read from Apple Health, the
  error log, the look and other small per-phone preferences.
- **Access.** `supabase/accounts.sql` keeps the tables out of the web API. The app can only call six functions,
  each limited to the signed-in person's own rows. `apps/web/src/cloud/schema.test.ts` runs that file on a
  real Postgres and checks this.

Code: `apps/web/src/cloud/` (`api.ts` talks to the server, `sync.ts` decides what to copy, `useAccount.ts`
joins it to the app) and `apps/web/src/ui/Account.tsx`.

## Setting up the project

1. At supabase.com, create an account and a new project on the **Free** plan, in a US region. Keep the database
   password somewhere safe; the app doesn't need it.
2. **SQL Editor:** paste all of `supabase/accounts.sql` and press Run.
3. **Email sender.** Supabase's own sender only writes to the project's team, about two emails an hour, so
   real users need another one: Authentication → Emails → SMTP Settings. A Gmail account works to start
   (host `smtp.gmail.com`, port 465, the Gmail address as both sender and username, and a Google app password,
   which needs 2-step verification). A service such as Resend needs a domain of our own.
4. **Email templates** (Authentication → Emails): in both **Confirm sign up** (new people) and **Magic link or OTP**
   (returning people), replace the link with the code:
   `<p>Your RepCurve code is <b>{{ .Token }}</b>. If you didn't ask for it, ignore this email.</p>`
5. From the project's API settings, copy the **Project URL** and the **publishable key** into `cloudConfig.ts`,
   under `test` first. Both are public. The secret key and the database password never go in the app or the repo.
6. Try it in RepCurve Test: sign up, log a workout, delete the app's data, sign in again.

A free project pauses after about a week with nobody using it and has to be woken from its dashboard. Until
then sign-in fails with a "can't reach the account server" message and phones keep saving locally.

## Before switching it on in the real app

Change all of these in the same update, not earlier: the live pages describe the version people have now.
`cloudConfig.test.ts` fails if `main` is filled in while the first two still say there are no accounts.

1. **`apps/web/public/privacy.html`**, with a new effective date:
   - Short version: "RepCurve works without an account, and then what you enter stays on your device. If you create
     an account, a copy of your training is stored in our database so you can get it back. No analytics, no ads,
     no tracking, and we never sell or share your data."
   - New section, **If you create an account**: "We store your email address, your username, and a copy of your profile
     (sex, age, height, typed weight), injuries, pain and soreness notes, answers to health questions, plan,
     workouts, mobility sessions and settings. We use them only to sign you in and bring your training back. The
     database is hosted by Supabase in the United States, which processes it for us; [email sender] delivers the
     sign-in codes. As the people who run the database we can technically see what's in it, and only look to fix
     a problem or answer you. Weight read from Apple Health is never sent."
   - Deleting: "Settings → Account → Delete account deletes your account and everything in it from our database
     straight away. Reset all data on your phone doesn't delete your account." Remove "we hold none of your data".
   - Children: "We do not knowingly collect anything from anyone under 14."
   - "Where it's kept" and "Changes": remove the statements that nothing is ever sent.
2. **`apps/web/ios/App/App/PrivacyInfo.xcprivacy`**: `NSPrivacyCollectedDataTypes` gets Email Address, User ID, Health and
   Fitness (`NSPrivacyCollectedDataTypeEmailAddress`, `…UserID`, `…Health`, `…Fitness`), each linked to the person,
   not used for tracking, purpose App Functionality.
3. **App Store Connect → App Privacy** (`docs/app-store/privacy-answers.md`): "Yes, we collect data", with the same four types,
   linked to the user, App Functionality only, no tracking.
4. **`docs/app-store/review-notes.md`**: accounts are optional; how to reach sign-in and Delete account; and a demo login.
   Apple asks for one, and sign-in uses an emailed code, so this needs a mailbox the reviewer can open.
5. **Listing and support page**: remove "no account" and "stays on your device" wording, and say how to delete an account.
6. The email sender works for an address outside the project's team.
