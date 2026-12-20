# Listing text

Character limits are App Store Connect's. Counts are for the text as written.

**Name** (30): `RepCurve: Fitness` (17). Plain "RepCurve" was already taken in App Store Connect
(20 Dec 2026). The name under the icon on the Home Screen stays `RepCurve` (CFBundleDisplayName
in `ios/App/App/Info.plist`); Apple allows a shorter home-screen name that matches the store name's start.

**Subtitle** (30): `Strength training that adapts` (29)

**Category:** Health & Fitness. Secondary: none.

**Price:** Free download with an in-app subscription (RepCurve Pro, $4.99/month, 2 weeks free).

**Promotional text** (170, can change without a new build):

> Two weeks free. A plan built around your body, goal, time and equipment, with every weight and rep picked for you and adjusted after each session.

**Keywords** (100, comma separated, no spaces, don't repeat words from the name, so no "fitness"):

`gym,lifting,strength,weights,dumbbell,home workout,planner,progressive overload,beginner,log,tracker`

(100 characters: at the limit)

**Description** (4000):

> RepCurve builds a strength plan around you, then coaches you through every set.
>
> Tell it your age, experience, goal, how many days and minutes you have, and what equipment you can use, at home or at the gym. RepCurve picks each exercise, weight and rep target, and adjusts the next session from how this one felt.
>
> PLANS THAT FIT YOUR LIFE
> • 10 to 60 minutes, 2 to 6 days a week
> • Full body, upper/lower, push/pull or push/pull/legs, with cardio and mobility mixed in
> • Home dumbbells, bands, a full gym, or two places with different gear
> • Short on time today? Change the minutes and the session rebuilds
>
> COACHING IN EVERY SET
> • Pre-filled weight and reps; one tap to log a set
> • Tell it how many reps you had left, and it picks the next weight
> • Rest timers with haptics, a notification and a Lock Screen countdown when your phone is locked
> • Swap any exercise for one your equipment allows, and see how to do it
> • Flag pain on a set and RepCurve works around it next time
>
> SEE YOUR CURVE
> • Strength trends and estimated one-rep max for each lift
> • Weekly activity against the WHO guidelines
> • Streaks, records and a share card when you hit one
> • Optional Apple Health: save each workout, read your body weight
>
> PRIVATE BY DESIGN
> No account, no ads, no tracking. Your training stays on your phone. Export a backup any time.
>
> REPCURVE PRO
> RepCurve is free to download and set up. Starting workouts needs RepCurve Pro: $4.99 a month (US; local prices elsewhere) after a 2-week free trial for new subscribers. Payment is charged to your Apple Account when you confirm. The subscription renews automatically unless you turn it off at least 24 hours before the end of the current period, and your account is charged for renewal within 24 hours before the period ends. Manage or cancel in Settings → your name → Subscriptions. Without Pro you can still see your plan, history and progress, and export your data.
>
> Terms of Use: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
> Privacy Policy: https://lukeoch20.github.io/RepCurve/privacy.html
>
> RepCurve gives general fitness guidance, not medical advice. Check with a doctor before starting a new program.

Check before pasting: the description's feature claims match the build. The Lock Screen countdown
needs the RestTimerWidget target from `docs/ios.md`; drop that phrase if it isn't added.

**Support URL:** https://lukeoch20.github.io/RepCurve/support.html

**Marketing URL** (optional): https://lukeoch20.github.io/RepCurve/

**Privacy Policy URL:** https://lukeoch20.github.io/RepCurve/privacy.html

**Copyright:** `2026 Luke` (use your legal name or business name as it appears on your developer account)

**Version:** 1.0 · **Build:** from Xcode (CURRENT_PROJECT_VERSION)

**Screenshots:** `screenshots/01-today.png` … `04-plan.png`, 1320 × 2868 (6.9" iPhone). App Store
Connect scales them for smaller iPhones. iPad screenshots aren't needed: the app is iPhone only.
