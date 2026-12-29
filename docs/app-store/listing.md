# Listing text

Character limits are App Store Connect's. Counts are for the text as written.

**Name** (30): `RepCurve: Fitness` (17). Plain "RepCurve" was already taken in App Store Connect
(20 Dec 2026). The name under the icon on the Home Screen stays `RepCurve` (CFBundleDisplayName
in `ios/App/App/Info.plist`), which is fine as long as it stays close to the store name.

**Subtitle** (30): `Strength training that adapts` (29)

**Category:** Health & Fitness. Secondary: none.

**Price:** Free. No in-app purchases, no subscription, no ads. An account (email sign-in) is part of 1.0.

**Availability:** United States only (see [availability.md](availability.md)).

**Promotional text** (170, can change without a new build):

> Free, with no ads. A strength plan built around your body, goal, time and equipment, adjusted after every session.

**Keywords** (100, comma separated, no spaces, don't repeat words from the name, so no "fitness"):

`gym,lifting,strength,weights,dumbbell,home workout,planner,progressive overload,beginner,log,tracker`

(100 characters: at the limit)

**Description** (4000):

> General fitness guidance only, not medical advice. Check with a doctor before starting a new exercise program, especially with an injury or health condition, and stop any exercise that causes pain.
>
> RepCurve builds a strength plan around you, then coaches you through every set. Free, with no ads.
>
> Tell it your age, experience, goal, how many days and minutes you have, and what equipment you can use, at home or at the gym. RepCurve picks each exercise, weight and rep target, starting gently and rounding down to the weights you own, and adjusts the next session from how this one felt.
>
> PLANS THAT FIT YOUR LIFE
> • 10 to 60 minutes, 2 to 6 days a week
> • Full body, upper/lower, push/pull or push/pull/legs, with cardio and mobility mixed in
> • Home dumbbells, bands, a full gym, or two places with different gear
> • Short on time today? Change the minutes and the session rebuilds
>
> COACHING IN EVERY SET
> • Pre-filled weight and reps; one tap to log a set
> • Say how each set felt (Easy, Right, Too hard or Form broke) and the next weight follows. Experienced lifters can count reps left instead
> • First-time lifters start with fewer sets, and coming back after a break starts lighter
> • Rest timers with haptics, and a notification when rest is over with your phone locked
> • Swap any exercise for one your equipment allows, and see how to do it
> • Flag pain on a set and RepCurve works around it next time
>
> SEE YOUR CURVE
> • Strength trends and estimated one-rep max for each lift
> • Weekly activity against the WHO guidelines
> • Streaks, records and a share card when you hit one
> • Optional Apple Health: save each workout, read your body weight
>
> YOUR TRAINING, BACKED UP
> Sign in with your email and your plan and workouts are saved to your account, so they come back on a new phone. No ads and no tracking. Export a copy any time.
>
> Terms of Use: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
> Privacy Policy: https://lukeoch20.github.io/RepCurve/privacy.html

Check before pasting: the description's feature claims match the build. The Lock Screen countdown
isn't claimed because the RestTimerWidget target isn't in the build yet; add the claim back once it is.

**Support URL:** https://lukeoch20.github.io/RepCurve/support.html

**Marketing URL** (optional): https://lukeoch20.github.io/RepCurve/

**Privacy Policy URL:** https://lukeoch20.github.io/RepCurve/privacy.html

**Copyright:** `2026 John Lucas Och`

**Version:** 1.0 · **Build:** the newest build the iOS release workflow uploaded from `main` (build number = workflow run number)

**Screenshots:** `screenshots/01-today.png` … `04-plan.png`, 1320 × 2868 (6.9" iPhone). App Store
Connect scales them for smaller iPhones. iPad screenshots aren't needed: the app is iPhone only.
