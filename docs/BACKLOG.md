# RepCurve backlog

Features agreed but not built yet, most important first. Each says what the user sees, what the
engine does with it, and what it needs from the data. Build order is at the end.

---

## B1. One training profile that every piece of feedback feeds

**The idea.** RepCurve is already building a picture of each person (their working weights, how hard
sets feel, what they swap out, what hurts) and using it to plan the next session and to project their
progress. That picture should be one explicit thing, so that **every kind of feedback lands in the same
place and shapes future workouts**, and the user can see what the app has learned.

**What feeds it today, and what's missing**

| Feedback | Collected today | Used today | Gap |
| --- | --- | --- | --- |
| Reps and reps in reserve on each set | Yes | Yes: weight, reps and rep range per exercise; strain → deloads | None |
| Benchmark sets | Yes | Yes: starting weights | None |
| "It hurt" | Yes | Yes: that exercise held a step lighter with a check-in next time | Doesn't carry to other exercises that load the same area |
| Where it hurt (knee, shoulder…) | Yes, on the set | **Yes (B1 groundwork):** other exercises that load that area get the check-in, skip benchmarks and hold steady until two pain-free sessions or six weeks | Areas no exercise is marked for (hip, elbow, neck) are kept for the profile screen only |
| Swap "don't like it" | Yes | Yes: permanent swap | Not visible anywhere as a preference |
| Swap "it's taken", "too hard", "couldn't balance" | Chosen in the sheet | **Yes (B1 groundwork):** every swap and its reason is saved; a second "too hard" or "couldn't balance" for the same exercise makes the swap stick by default | "It's taken" is deliberately not learned (it's about the gym, not you) |
| Still sore from last time | **No** | No | See B2 |
| Cardio effort (1–10) | Yes | Yes: next cardio session | None |
| Progress vs projection | Yes | Yes: personal factor on the projection | None |

**Proposal.** A derived `TrainingProfile`, computed from the saved history and training state rather than
stored as a second copy (one source of truth, so it can never drift). The planner, the progression rules
and the projection all read from it. It holds:

- **Per exercise:** working weight, rep range, trend, last reps in reserve, calibrated or not (all exist today).
- **Per muscle group:** weekly sets it handles without lingering soreness, typical recovery days, recent soreness.
- **Preferences:** exercises disliked, exercises found too hard or unstable, preferred cardio activity.
- **Cautions:** pain areas with dates. Exercises loading a flagged area get the same "check in first,
  nothing heavier" treatment as the one that hurt, until a few pain-free sessions pass.
- **Trends:** adherence, rate of progress against the projection (feeds the existing personal factor).

**What the user sees.** A "What RepCurve knows about you" screen (Progress or Settings) in plain words,
each line with a way to correct it, for example:

- "Shoulders: pain flagged twice, last on 3 Oct. Overhead presses held a step lighter." [Forget this]
- "Doesn't like: Bulgarian split squat. Swapped for reverse lunges." [Bring it back]
- "Legs usually still sore 2 days after leg day. Leg sets reduced by 1." [Reset]

**Why explicit.** It makes the app's decisions explainable ("why is this lighter?"), lets the user fix a
wrong assumption, and gives every new kind of feedback an obvious home instead of another special case.

---

## B2. "Still sore" check-in

**What the user sees.**
- On Today, before starting: "Still sore from last time?" opens chips for the muscle groups in today's
  plan (Chest, Back, Quads, Hamstrings, Glutes, Shoulders, Arms, Calves, Core) and a level for each:
  **a bit** or **very**.
- During the session, on an exercise card: "Still sore" next to Swap, for the muscles that exercise works.
- The plan updates straight away and says what changed ("Quads still very sore: squats swapped for
  hip hinges today, and one set fewer of lunges").

**What the engine does.** This follows the evidence that ordinary next-day soreness isn't a reason to skip
training, but heavy soreness means lower volume and no new progress for those muscles that day.
- **A bit sore:** keep the exercises, take one set off the exercises whose prime movers include that group,
  and don't move the weight up today. Lower reps that day don't count as a stall.
- **Very sore:** swap those exercises for ones that train other groups (same rules as Swap), or hold them
  at a light technique weight if nothing else fits. Sets from that day never drive the weight down.
- **Learning (via B1):** if the same group is still sore at its next session three times in a row, trim
  one set a session for that group until it stops, and note the change on the profile screen. If
  soreness never comes up, nothing changes.
- Soreness and "It hurt" stay separate: soreness is normal muscle fatigue; "It hurt" is pain and goes
  through the pain flow.

**Data.** `soreness?: { group: string; level: "bit" | "very" }[]` on the active session and the session
record; progression reads it so that day's sets are judged fairly.

**Overlap.** This replaces the "Readiness (post-MVP)" idea in PLAN.md §3.8 for soreness. Sleep and
stress could join the same check-in later.

---

## B3. "Stronger than X% of people like you"

**The idea.** Show where the user stands: "You're stronger than about 38% of women aged 30–39", for
their whole body and per lift, and let them set a goal ("reach the 50th percentile"). A clear, self-chosen
endpoint gives a reason to keep showing up, alongside the curve and lift levels (which only compare you
with your own start).

**Sanity check: worth doing, with care on four things.**

1. **"Population" or "people who lift"?** These give very different answers. Most adults don't strength
   train, so a few months of training can put someone above the general-population median while they
   are still near the bottom among gym-goers. Say which one every time, and default to the general
   population, which is the encouraging and honest comparison for this app's audience.
2. **Data exists for some lifts, not all.** Usable reference data, to confirm in a research pass:
   - push-up test norms by age and sex (fitness-testing guidelines, e.g. ACSM and the Canadian norms);
   - 1-rep max bench press and leg press relative to body weight by age and sex (ACSM tables from Cooper
     Institute data);
   - grip strength by age and sex (large national samples);
   - crowd-sourced lifter data for the barbell lifts (only for "among lifters").

   There's little population data for curls, rows or most dumbbell lifts. Per-lift percentiles should
   appear only where a defensible reference exists; other lifts keep their lift level.
3. **Our lifts aren't the tested lifts.** Most home users press dumbbells, not a barbell, and the
   conversion adds uncertainty. Show a range ("about the 35th–45th percentile"), never a falsely precise
   number, and widen it when the lift is converted.
4. **Make it motivating, not discouraging.** Compare within age and sex by default (kinder and fairer),
   show progress toward the next band ("6 more push-ups to the 50th"), and let users hide it.

**Shape.**
- Per-lift percentiles where data exists: push-ups first (direct, everyone can do them), then the barbell
  lifts and leg press for gym users, then dumbbell presses as converted estimates.
- An overall strength score: the average of the push, pull and leg percentiles available, labelled as an
  estimate. If pulling has no reference data, show the overall score from what there is and say so.
- A goal: "Reach the 50th percentile" on Progress, with an estimated date from the projection model.
- Filters: everyone / my sex / my age group / both.

**Before building:** a research pass to collect and cite the reference tables (age bands, sex, the test
each one used), the same way the exercise evidence review was done, plus a decision on converting
dumbbell lifts.

## B4. Style previews in Settings

**Built.** The preview table is `PREVIEWS` in `platform/style.ts` (checked against the stylesheets by
`style.test.ts`); the preview itself is `LookPreview` in `ui/Looks.tsx`. Non-Classic looks show their
light version.

**The problem.** Every option in Settings → Style is drawn in the style that's active now, so with Pixel
Press on, "Classic" shows up in pixel lettering on lavender and tells you nothing about Classic.

**What the user sees.** Each option is a small preview in that style's own look:
- a header band in the style's header colour, with the name in its heading font (pixel lettering for Pixel
  Press, the serif for Classic);
- a sample card on the style's page colour, with a line of body text in its font;
- a sample button in its main button colour and shape (Bluebird's bevelled green, Fired Forge's ember);
- the chosen style keeps an outline in the current style, so it's clear which one is active.

Classic follows the phone's light or dark mode, so its preview shows light and dark side by side.

**How.** All fonts are already loaded, so there's nothing new to download. Each style's handful of
preview colours lives in one small table rather than re-running its whole stylesheet inside the card,
which would clash with the active style's rules. A test checks those colours against the real
stylesheets, so a preview can't drift from the look it shows.

**Effort.** Small: about half a day. It's also the first slice of B5.

---

## B5. Looks as rewards

**Renamed in the Fieldhouse redesign (Dec 2026).** The looks are now Fieldhouse (Bluebird), Clubhouse (Classic),
Foundry (Fired Forge), Arcade (Pixel Press), Gold Cup (Gold Plated) and Diamond (Cut Like a Diamond). How each one
is earned, and the ids saved on people's phones, did not change. The notes below use the old names.

**Built** (first four rungs: Fired Forge, Pixel Press, Gold Plated, Cut Like a Diamond). The decisions taken:
1. Free set: Bluebird light and dark, and Classic.
2. Any one route unlocks a look.
3. Look 3 isn't commissioned yet, so that rung is skipped for now; its badges (50 workouts, level 10,
   12-week streak, a monthly challenge) already exist, ready for when it arrives.

Also: light and dark unlock together; the style in use when this shipped stays unlocked, recorded once
per device next to the style setting (`keptLooks` in `platform/style.ts`), and that same list keeps any
look used or earned on the device, so a look never locks again even if the history that earned it is
reset. In RepCurve Test every look is open (Settings still says how each is earned in RepCurve). New
badges for the routes: "Getting stronger" (a first record and a first harder move), "Three full weeks"
and "Level 15". The rules are `LADDER` in `model/looks.ts`.

**The idea.** Some looks are earned. Each one unlocks through whichever comes first of three routes:
showing up, getting stronger, or staying consistent. Every route is a badge, so there's one system:
badges are worked out from the history, which means unlocks survive a backup and restore and nothing new
is stored.

**Principles.**
- **More than one way in.** Someone who trains steadily but gets stronger slowly isn't stuck behind a
  strength wall, and the reverse.
- **Strength against yourself.** Strength routes use lift levels (each about 5% stronger than your own
  start) and personal records, never absolute numbers like "bench your body weight", which would lock
  out home trainees with light dumbbells.
- **Early rewards.** Most people drift off in the first month, and a gym habit takes months to form. At
  three workouts a week, 10 workouts is about weeks 3–4, 25 about month 2, 50 about month 4, 100 about
  month 8.
- **Unlocked for good.** Light and dark unlock together (dark mode is a comfort setting, not a prize), a
  look never locks again, and whatever style someone uses today stays unlocked for them.
- **Coming back counts.** Rewarding a return after missed workouts was the most effective of 54 nudges
  in a megastudy of gym members, so a comeback route is on the ladder.

**The ladder (first sketch).** Each look unlocks with whichever route comes first.

| Look | Showing up | Getting stronger | Staying consistent |
| --- | --- | --- | --- |
| Bluebird light and dark, Classic | Free | | |
| Fired Forge | 10 workouts | First personal record and first harder version of a move | 4-week streak |
| Pixel Press | 25 workouts | Level 5 on any lift (about 25% stronger) | Every planned session in a week, 3 times |
| New look 3 | 50 workouts | Level 10 on any lift | 12-week streak, or a monthly challenge met |
| Gold Plated (look 4) | 100 workouts | 50 personal records | Half a year of weekly training |
| Cut Like a Diamond (look 5, the highest) | 250 workouts | Level 15 on any lift | A whole year, or coming back after a break 5 times |

The first workout gets an immediate small win that isn't a look (a curve colour or a finish-screen
celebration), so the looks stay meaningful.

**What the user sees.**
- **Settings → Style:** B4's previews; locked looks are dimmed with a lock and their routes and progress,
  e.g. "Unlocks with: 10 workouts (3 to go) or a 4-week streak (2 weeks to go)".
- **Finish screen:** "New look unlocked: Fired Forge", with a Try it button.
- **Progress:** the next unlock and how close it is, beside the badges.

**Data.** None new. Each look lists the badge ids that unlock it; a look is unlocked when any of its badges
is earned, or it's the style in use when this ships (kept in the per-device style setting).

**Open decisions.**
1. Is the free set right: Bluebird light and dark, and Classic? (Suggested: yes.)
2. Any one route unlocks a look, or do some looks need all three? (Suggested: any one.)
3. Four looks can be locked today: Fired Forge, Pixel Press, Gold Plated and Cut Like a Diamond (built;
   open to everyone in the test app until this ships). Commission the remaining one (look 3) from the
   artist (the theme kit already covers what it needs), or fill that rung with smaller cosmetics for now
   (curve colours, celebration effects, a title on Progress)?

**Build.** First slice: B4's previews plus locks on Fired Forge and Pixel Press, with the new badges the
first two rungs need. Higher rungs as new looks arrive.

---

## B6. Exercise catalog audit (2026-10-18): what's left

The audit judged the library by coverage per home setup (no equipment, a chair, one dumbbell, a pair,
bands with no anchor), not by count. Done: one-arm floor press, curl and lateral raise and the one-arm
overhead press (planned only without a pair), seated band row, band lateral raise and pull-apart,
hands-elevated pike push-up, bodyweight good morning (planned only when nothing loads the hinge), bird
dog, side-lying hip adduction (a swap); bridges, calf raises, split squats and pike push-ups now lead on
to their harder versions; band overhead press and band curl are planned; mini loop bands are their own
item. `packages/engine/src/equipment-coverage.test.ts` holds the five setups to the standard.

**Still open**
- **Loaded carries.** The suitcase carry is timed, so its dumbbell isn't tracked or progressed. Needs a
  load type that progresses weight and time together (and a "suitcase hold" for small rooms).
- **Adductors.** Kept off the weekly volume targets on purpose: squats and lunges train them, and
  adding an 11th muscle changes every plan. Revisit if people ask for inner-thigh work.
- **Lower-priority additions:** close-grip push-up, prone reverse snow angel, anchored band chest press,
  short-lever Copenhagen plank, foot-assisted pull-up.
- **Hex dumbbells.** The renegade row needs dumbbells that don't roll; the app can't tell, so its note
  says so. Ask only if more exercises come to need it.

---

## B7. Programs: mobility is in, rehab is not

**Where this came from.** The ask was "special sessions": a good stretching workout, hip mobility and
strengthening, six-week plans, and a physical-therapy-style section for a proximal hamstring
tendinopathy. The first plan put all of it in one "Programs" feature. An adversarial review changed
the order: build the session foundations on low-risk mobility work first, and build nothing that
manages an injury until a clinician has reviewed its rules.

**Release 1, built (2026-11-10).** Mobility lives under Plan, with a way in on Today; no new tab.

- **Routines:** one six-week block ("Hips: mobility and strength", three sessions a week, three
  levels) and three quick sessions (morning, desk-day, wind-down). Definitions are versioned
  (`ROUTINES` in `packages/exercises/src/mobility.ts`), so a saved session says what it was built from.
- **The player:** one step at a time. Each hold waits for a tap on Start, then counts down and
  beeps; reps wait for Done. Hands-free, where holds follow on by themselves after a short
  countdown, is a switch that starts off. Pause, skip and "Something hurts" are always there, and
  "Something hurts" pauses first and asks second. A reload brings the session back paused.
- **One day, one schedule:** with a block running, Today shows its next session beside the workout,
  the total time, which comes first, and a shorter workout that fits both into the usual time.
- **A practice block, not a ladder:** sessions run in order, so a missed day waits. A session counts
  when half of it is done. Two weeks away eases back a level. The person can stay at a level, pause
  or end. After 18 sessions the app asks them to look back and choose; it doesn't promise a result.
- **What it does with what it knows:** drills that bother a sore area in the profile are swapped for
  a gentler one or left out, and the app says so. Strength exercises borrowed from the library are
  left out when the week's workouts already train that movement, so nothing is added twice. Any
  drill can be left out for good.
- **Planned against done:** each session keeps the seconds planned and done per drill, and any drill
  stopped for pain, for a year.
- **What it claims:** only what `docs/EVIDENCE.md` section 16 supports, shown in the app as "What
  stretching does, and what it doesn't". No injury, soreness or posture claims. No questionnaire.

**Release 2, not started: a reviewed hamstring pilot.** Nothing here is built until a physiotherapist
has read and signed off the rules. What the review said the design needs:

- **Who it's for is not where it hurts.** Entry is by a clinician's diagnosis or advice, with clear
  exclusions, not by tapping a body part.
- **A decision table, not one rule.** The "up to 3 out of 10 and settled by morning" rule becomes a
  table: pain during, pain after, pain the next morning, each compared with the person's own usual
  level, each leading to hold, ease back or carry on.
- **Missing answers stay unknown.** No check-in is never read as "fine". The next-morning question is
  asked relative to when the exercise was done.
- **Pain and effort are separate questions,** and the stop control from Release 1 stays.
- **Stages are proposed, not imposed.** The app suggests moving on or back and the person confirms.
- **One workload.** Rehab work counts toward the week and replaces hamstring work in the plan rather
  than sitting on top of it. Exercises that compress the tendon are described neutrally, with no
  "protect" language.
- **Two levels of warning:** stop and get checked soon, and stop and get help now.
- **Ask before building:** whether this is general wellness or a medical device under FDA guidance.
  That decides the wording and how much the app may decide by itself.
- **Records:** versioned program definitions, planned against completed doses, and a lifecycle
  (started, paused, finished, stopped) carry over from Release 1.

**Release 3, later: more areas.** Only after the pilot has been used. An export of what was done, for
a clinician, comes before any body map. No target for how many exercises the library should have.

**Smaller things Release 1 left out:** spoken cues; reminders for block sessions; mobility on the
Progress calendar and in the weekly strip; left-out and stopped drills on the "What RepCurve knows
about you" screen; routines for shoulders and ankles; a harder fourth level.

---

## B8. Accounts and cloud sync (after launch)

**Update, 29 Dec 2026.** Luke chose accounts with our own database (CS-04 to CS-07) in version
1.0, ahead of iCloud sync. Built and switched off: see `docs/accounts.md`. The rest of this section is the
earlier scope.

**Status.** Scoped 18 Dec 2026, not scheduled. Luke decided to launch on the App Store without sync or
server work, so nothing here blocks launch. The subscription, the 2-week trial and friend codes don't need
it either: Apple ties purchases to the Apple ID, and Restore Purchases works without our own accounts.

**When to start.** Any of: support requests for using two devices or for getting data back on a new phone
without a backup file; a social feature (friends, leaderboards, sharing a profile) is agreed; or an
Android or web-with-sync version is planned.

**Where things stand.** The App Store build keeps everything on the phone (IndexedDB through
`devicePersistence` in `apps/web/src/store/persistence.ts`); moving to a new phone means Backup and
Restore. The claude.ai page build already syncs to an account through `claudePersistence`: a revision
number on `core` refuses stale writes (`ConflictError`), session records are one document each, and
writes that never arrived are kept and re-sent. That `Persistence` interface is the seam a cloud
version plugs into, so most of the app doesn't change.

**Recommended path, in two stages.**
1. **iCloud sync first** (CS-01 to CS-03). CloudKit's private database lives in each person's own iCloud
   account: no server to run or pay for, no sign-in screen, no usernames, nothing for us to delete, and
   no new data collected by us for the privacy label. It covers the likely asks (second device, new
   phone). Limit: Apple devices only, and no social features.
2. **Our own backend only if stage 1 isn't enough** (CS-04 to CS-08): social features, Android or web.
   That brings Sign in with Apple, unique usernames, in-app account deletion, a longer privacy
   disclosure, and running costs.

Priority below is within this section (P1 = stage 1, P2 = stage 2). Effort: S under a week part time,
M one to two weeks, L three weeks or more.

---

### CS-01 · P1 · M · Merge rules and a cloud storage seam

Today a stale write is refused and the page reloads, which is fine for one browser tab but wrong for two
phones used offline. Define how two copies merge, independent of where they are stored:
- **Session records:** union by `id` (they're append-only), sorted by `index` then `finishedAt`.
- **Core (setup, training state):** keep the revision check; on a conflict, rebuild training state by
  replaying the merged history rather than picking one side, and keep the newer device's settings.
- **Active session:** belongs to the device running it; another device shows "Workout in progress on
  your other iPhone" with Resume here / Discard.
- Health-sourced values (body weight read from Apple Health) are marked as such so CS-02 can leave them
  out (see the note there).

**Acceptance criteria.** Pure merge functions in `apps/web/src/model/` with tests: two devices each log
sessions offline, then merge with no record lost or duplicated, the same weights as replaying in date
order, and an active session never overwritten. A `cloud` `StorageKind` that wraps `devicePersistence`
(the phone stays the source of truth; the cloud is a copy) and passes the existing persistence tests.

### CS-02 · P1 · L · iCloud sync with CloudKit

A Swift Capacitor plugin (same pattern as the Health and Live Activity plugins) that mirrors the store to
the CloudKit private database: one record for core, one per session, change tokens for pulling what
changed, and a silent push subscription so the other device updates soon after. Needs the iCloud
capability and a container added in Xcode on Luke's Mac.
- If iCloud is off or full, the app keeps working on the device and says so once in Settings.
- **Health data:** Apple's rules say data from HealthKit must not be stored in iCloud (guideline 5.1.3;
  recheck the current wording when this starts). Anything read from Apple Health stays on the device.

**Acceptance criteria.** On two devices with the same Apple ID (Simulator plus one phone is enough):
a workout logged on one appears on the other; a fresh install on a new device shows full history after
first launch; airplane-mode edits on both merge per CS-01; turning iCloud off loses nothing locally.
No Health-sourced field is in any CloudKit record (automated check on the record payloads).

### CS-03 · P1 · S · Sync controls and copy

Settings: an "iCloud sync" row with on/off, last synced time and "Remove RepCurve data from iCloud".
Update the in-app privacy note and the backup tips (Backup stays, for moving off Apple devices).
Recheck the App Store privacy label: data in the user's own iCloud private database isn't collected by
us, so the label shouldn't change, but confirm when filling it in.

**Acceptance criteria.** Turning sync off stops all CloudKit calls; removing iCloud data deletes the
zone and leaves the phone's copy intact. Copy reviewed in all styles at 320 px.

---

### CS-04 · P2 · L · Backend and sign-in

Only if stage 2 is triggered. A hosted backend (Supabase or Firebase are the usual fits for one developer;
pick when it starts, on price and data region). Sign in with Apple as the main option, since it's the
least friction on iPhone and Apple requires an equivalent private option whenever other social logins are
offered (guideline 4.8). Row-level rules so each person can only read and write their own data. A
`server` persistence using the CS-01 merge rules, and a one-time upload of the phone's (or iCloud's)
existing history on first sign-in. Accounts stay optional: the app works signed out.

**Acceptance criteria.** Sign in, sign out and sign in on a second device keep history whole; a user
can't read another user's rows (test against the access rules); signed-out use is unchanged.

### CS-05 · P2 · M · In-app account deletion

Required by Apple once accounts can be created (guideline 5.1.1(v)): deletion must start inside the app,
not by email or support, and must remove the account and its data, not just deactivate it. Revoke the
Sign in with Apple token through Apple's REST API as part of deletion. Offer a backup download first,
and keep the subscription separate (it's managed in the Apple ID; say so on the screen).

**Acceptance criteria.** Settings → Account → Delete account removes server rows and the auth user
within the stated time, revokes the Apple token, and leaves the app usable signed out with the
phone's copy (or cleared, if the user chooses).

### CS-06 · P2 · M · Unique usernames

Only needed for social features; sync alone doesn't need them. Case-insensitive unique handle (letters,
numbers, underscore, 3 to 20 characters) enforced by a database unique index, reserved and offensive
names blocked, change at most once every 30 days, old handle held for 30 days. Shown only where other
people see you.

**Acceptance criteria.** Two simultaneous claims of the same handle: exactly one wins. Availability check
as you type, final check on save. Report-a-username path for moderation.

### CS-07 · P2 · M · Privacy, policy and data rights

Update the privacy policy and the App Store privacy label (fitness data and user ID become "linked to
you"), add data export from the account, list the backend as a processor, and state the data region and
retention. Keep Apple Health data off the server unless the policy and label say so explicitly.

**Acceptance criteria.** Label, policy and in-app copy agree; export returns everything the server holds
for that user as JSON the app's Restore can read.

### CS-08 · P2 · S · Running it

Error and latency monitoring, daily backups with a tested restore, a monthly cost alert, and a status
note in the app when the server is unreachable (the phone copy keeps working, per CS-01).

**Acceptance criteria.** A restore drill from backup into a scratch project succeeds; the app with the
server blocked logs a workout and syncs it when the server returns.

---

## Build order

1. ~~**B1 groundwork:** add the derived profile and route existing feedback through it, starting with the two
   gaps that are already collected but ignored: pain area, and the "too hard" and "couldn't balance" swap reasons.~~
   Done: `buildProfile` / `applyProfile` in the engine, `profileFor` in the app.
2. ~~**B2:** the soreness check-in as the first new input to the profile.~~
   Done, smaller than drafted above: on Today, only when today's plan works a muscle a session in the
   last three days worked, "Still sore from yesterday's session?" with Not sore / A bit / Very and, for
   more than one muscle, where. A bit changes nothing; very takes one set off the exercises whose prime
   movers are sore (never below one, never more than one under the superset's rounds) and holds their
   weight (`applySoreness`, `recordSoreSession` in `packages/engine/src/soreness.ts`). Groups are the
   engine's muscles (biceps and triceps apart, so push then pull doesn't ask). The answers are saved
   with the session and the profile keeps them per muscle. Not yet: swapping very sore exercises,
   "Still sore" on an exercise card, and trimming sets after three sore check-ins in a row.
3. ~~**B1 screen:** "What RepCurve knows about you", with corrections.~~
   Done: from Settings and Progress. Level and volume step, weekly sets per muscle, pain cautions
   ("It's fine now"), swapped-out exercises ("Bring it back" / "Forget this"), soreness, and working
   weights with trends ("Re-test" gives a benchmark set next time). Corrections are stored in
   `core.profileOverrides` and read by `buildProfile`.
4. **B3:** research pass for reference tables, then push-up percentiles, then the rest.
5. ~~**B4:** style previews in Settings.~~ Done.
6. ~~**B5:** looks as rewards, first two rungs (Fired Forge and Pixel Press), once the open decisions are made.~~
   Done, with Gold Plated and Cut Like a Diamond too; look 3 waits for its art.
7. ~~**B7 release 1:** mobility routines and the timed session player.~~ Done.
8. **B7 release 2:** the hamstring pilot, after a physiotherapist has reviewed its rules.
9. **B8:** after launch, only when a trigger above shows up. Stage 1 (CS-01 to CS-03, iCloud sync) first,
   about 4 to 6 weeks part time; stage 2 (CS-04 to CS-08) only for social features, Android or web.
