# App Review Information

**Sign-in required:** Yes. Username: the reviewer's email (`demo` in `apps/web/src/platform/cloudConfig.ts`). Password: its fixed
code. This repo is public, so the code is only ever typed into App Store Connect and Supabase.

**Contact information:** your name, phone and email (App Review only; not shown publicly).

**Notes** (paste into the Notes box):

> RepCurve is free, with no purchases or ads. An account backs up the person's training, so it comes back after a reinstall or on a new phone.
>
> To sign in: tap "Continue with email", enter the email above, tap "Email me a code", then type the password above as the code. If it asks for a username, pick any and turn on "Store my data in my account". This review account has a fixed code; everyone else is emailed a new one each time. Sign in with Apple and Google also work, with your own accounts. To delete an account: Settings → Account → Delete account (please use an account of your own for this, since it is immediate). An account made with Sign in with Apple asks you to confirm with Apple, so its token can be revoked.
>
> To reach and finish a workout:
> 1. Sign in as above. The "Not medical advice" notice is on the first screen, right above "Set up my plan". Tap "Set up my plan".
> 2. Enter any profile (age must be 14 or over) and tap Next through the steps. On the equipment step, pick at least one dumbbell weight or tap "None" under Dumbbells, or Next stays greyed out. On the last step tap "Start training". This takes about a minute.
> 3. On Today, tap "Start workout".
> 4. Each set is pre-filled. Tap "Log set N", then optionally pick your reps in reserve (0, 1, 2 or 3+); the rest timer runs between sets. First-time lifters get one set per exercise, so choosing "I train regularly" for experience gives a fuller session. To finish early, tap "Finish early" at the bottom of the session (or "End" at the top), then "Finish and save".
> 5. The finished screen shows the summary; tap Done to return to Today.
>
> Safety questions: if the age entered is 65 or over and experience is "New to it", three health questions appear on Today before the first session; any yes asks the person to check with a doctor first. Use an age under 65 to skip them. After two weeks or more without training, the app asks why before the next session.
>
> Optional features: Apple Health is off by default (Settings → Apple Health). Notifications are only requested when the person turns on training reminders, or when a rest timer is running and the phone locks.
>
> RepCurve gives general fitness guidance and says so prominently: on the first screen above "Set up my plan", at the top of Settings, during sessions, and at the top of the App Store description.

**Attachment** (optional): a short screen recording of steps 1–5 on a device helps if review asks.

These steps were walked through in the app built from the release code on 27 Dec 2026. Before pasting, walk through the steps on a TestFlight build and fix any button name that differs
(RC-12 acceptance: a reviewer can finish a workout using only these notes).
