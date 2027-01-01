# Starting weights, coming back and moving up

The rules behind first weights, breaks and progression. This is Luke's "FINAL PLAN v1.0" (approved 2026-12-24) as built.
The numbers live in `packages/engine/src/care.ts`; rule numbers in code comments refer to the table below.

**How solid each rule is:** **D** direct evidence for the principle, **I** indirect evidence, **J** judgement call.
Almost every exact number is a J: a product default, not a published figure. A trainer hasn't checked them. **[verify]**

## Rules

| # | Rule | Value | Basis | Where |
|---|---|---|---|---|
| 1 | Which weight counts | Logged, then entered at setup, then estimate | I | `state.ts` |
| 2 | Setup asks one recent working weight | Regular lifters whose plan uses weights; skippable | J | `Onboarding.tsx` |
| 3 | Known weight, under 365 days old | Skips rules 4–10 | I | `state.ts` |
| 4 | Body weight counted | min(actual, 30 × height in m²) | I | `loadBodyweightKg` |
| 5 | Base weight | Counted body weight × the exercise's ratio | J | `loads.ts` |
| 6 | First-time lifter | × 0.85 upper body and isolation, × 0.70 lower-body compounds | J | `experienceLoadFactor` |
| 7 | Novice / intermediate / advanced | × 1.0 / 1.2 / 1.4 | J | `LEVEL_LOAD_MULTIPLIER` |
| 8 | Ages 14–17 without a known weight | As a first-time lifter | I | `firstTimer` |
| 9 | Age 65–74, 75+ | Upper × 0.80, 0.70; lower × 0.70, 0.60 (by body part, isolation too) | I | `ageLoadFactor` |
| 10 | All of these multiply | No floor | J | `loads.ts` |
| 11 | First-timers' entry versions | Supported split squat before lunges and split squats; supported staggered hinge before single-leg RDL | I | `entry.ts` |
| 12 | First-timers 65+ or BMI 35+ | Chair squat, unweighted glute bridge, countertop push-up | I | `entry.ts` |
| 13 | Moving on from an entry version | 2 good sessions in a row | J | `UNLOCK_SESSIONS` |
| 14–16 | Rounding a first weight | Down; else the lightest if within 1.25× the target, at minimum reps; else another exercise | J | `startingPoint`, `entry.ts` |
| 17–23 | After a break | See the table below | J | `returnPlan` |
| 24 | 65+ and 112 days or more off | 5 points more off the weight | J | `returnPlan` |
| 25 | Rounding sets | Nearest, halves up, at least 1 | J | `returnSets` |
| 26–29 | Rounding a return weight | Nearest owned, ties lighter, never above the old one. A cut up to 15% that can't be made: same weight, 3 reps fewer. A cut of 20% or more: strictly lighter, or an easier version | J | `state.ts` |
| 30 | The cut is applied once | Then progress runs from what's lifted | J | `state.ts` |
| 31 | First-timers' sets | 1 the first time, up to 2 the second | I | `firstTimeSetCap` |
| 32 | Rep ranges | Each exercise's own | I | `loads.ts` |
| 33 | Feedback after a set | Reps in reserve (0, 1, 2, 3+), It hurt | I | `SessionRunner.tsx` |
| 34 | Down | One step or an easier version, next set | J | `advice.ts` |
| 35 | Up within a session | Once per exercise, 25% at most, first session from an estimate only, if a set is left | J | `advice.ts` |
| 36 | Every other step up | Next session | J | `progression.ts` |
| 37–39 | Benchmark set | 18–64: 3 good sessions and 7 days. 65–74: 3 and 14. 75+: 5 and 21 | J | `benchmarkGate` |
| 40 | No benchmark | Under 18, coming back, pain or lost form not settled, unsuitable exercises | I | `benchmarkAllowed` |
| 41 | Health questions, untrained 65+ | Before the first session; see below | I | `model/health.ts` |
| 42–44 | Intervals, untrained 65+ | Sessions 1–6 at 4 (max 5), 7–12 at 5 (max 6), then 6 (max 7, optional) | J | `gentleEffort` |

### Age over the years

Age is typed once and goes up by one on each anniversary of that day (`model/age.ts`), so rules 8, 9, 12, 24, 37–39 and 41–44 and the forecast follow it. Without a birthday it can be up to a year behind, never ahead. It doesn't change during a workout.

- Working weights don't drop on a birthday: they follow the sets logged. Age sets weights for exercises not done before, the wait before benchmark sets and the cut after a long break.
- Rules 12 and 41–44 are for people starting out at 65 or over. Someone who turns 65 after 60 or more strength sessions here (`PROMOTION_SESSIONS.fromNever`) has trained, so they don't apply (`trainedBefore65`). The 60 is a judgement call (J).

### After a break

Days since the last strength session. After illness, injury or surgery it's gentler; see below.

| Days off | Weight | Sets | For |
|---|---|---|---|
| 0–13 | 100% | 100% | – |
| 14–27 | 100% | one fewer if 3 or more | 1 good session |
| 28–55 | 90% | 75% | 2 |
| 56–111 | 85% | 75% | 2 |
| 112–181 | 80% (75% at 65+) | 50% | 3 |
| 182–364 | 70% (65% at 65+) | 50% | 4 |
| 365+ | lower of a fresh estimate and 60% (55% at 65+) | 50% | 4 |

Cardio: after 14 days or more without any, the first session is steady at effort 5/10 or below, with no intervals and no strong finish (`cardioReturn`, `CARDIO_RETURN_EFFORT`). Strength done in between doesn't count. The next one carries on as planned. A judgement call (J).

## Moving up and down

Checked top to bottom.

| What happened | Sessions in a row | What changes |
|---|---|---|
| Pain | 1 | Stop, and the pain steps start |
| 0 in reserve, or under the rep range | 1 | One step down on the next set |
| Top of the range, 3+ in reserve | 1 (2 if the step is over 25%) | One step up |
| Top of the range, 1 or 2 in reserve | 2 (3 if the step is over 25%) | One step up |
| In range, 1 or more in reserve | 1 | Same weight, one more rep |
| No feedback on a set | – | Nothing changes |

- Every planned set has to be at the same weight and reach the top. The hardest feedback counts.
- 3+ counts towards a 1-or-2 streak; 1 or 2 ends a 3+ streak. A bad session or a new weight ends both.
- A new weight starts at the bottom of the rep range. If it doesn't work out, the old one comes back.
- A **good session** is every planned set in range, at least 1 in reserve, with no pain. One per exercise per day counts.
- Moving to a harder version of a bodyweight exercise follows the same 25% rule, by the share of body weight lifted.

### Reps before a step over 25%

Approved by Luke 2026-12-25 on condition that it was checked against current practice and could differ by exercise. More reps are asked for only where they are normal for the exercise (`repsBeforeBigStep`):

| Exercise | Builds to | Usual top |
|---|---|---|
| Presses, rows, squats and hinges with weights | 15 | 12 or 15 |
| Arms, side raises, calves | 20 | 20 |
| Two-sided bodyweight (push-ups) | 25 | 20 |
| One side at a time | 12 | 12 |

Then the usual 2 easy or 3 right sessions, and the new weight starts at the bottom of the usual range. If it doesn't work out, the old weight comes back.

- Reps instead of weight is a sound way to progress for a while (Plotkin 2022), and light and heavy sets build similar muscle (Schoenfeld 2021). Very long sets feel harder and more unpleasant, so there's no gain in asking for 25 on a press.
- Standard advice is to add 2 to 10% at a time (ACSM 2009), which home dumbbells can't do. The size of these steps is why the extra care is here.
- A jump between dumbbells sounds bigger than it is, because the arms are part of the load. For a 185 lb person each arm is about 9 lb, so pressing 15 lb instead of 10 is roughly 25 to 30% more, not 50%. An estimate from body-segment tables, not a measurement.
- The exact numbers are J.
- Luke swapped Easy, Right, Too hard and Form broke for reps in reserve on 2026-12-29. 3+ counts as Easy did, 1 and 2 as Right, 0 as Too hard. Sets logged in the old words keep their meaning.
- The question comes right after a set is logged (Luke, 2026-12-30). The set is saved and the timer runs first; closing the question leaves it blank.
- The rest or switch countdown then opens as a pop-up over the workout with the next set's weight and reps, and closes itself at zero (Luke, 2026-12-31). Taps do nothing for a moment after any pop-up closes, so none can log a set by accident.
- Lost form is logged as 0, since the question is about good reps. So 0 also holds off benchmark sets until the next good session, as Form broke did.
- 3+ is counted as exactly 3 in strength estimates, the cautious reading. It used to take 4 or more to count as Easy.
- Holds ask for seconds in reserve: 0, 5, 10 or 15+, matching the 5 seconds a hold grows by.

## Health questions and medical breaks

Approved by Luke 2026-12-25. **A clinician hasn't checked the wording or the rules. [verify]**

People who start out untrained at 65 or over get three yes-or-no questions on Today before their first session: a diagnosed heart, kidney or metabolic condition; chest pain, dizziness, fainting or unusual breathlessness; a doctor's limit on exercise.

| Answers | What happens |
|---|---|
| All no | The plan as normal, intervals from 4 out of 10 |
| Any yes | No sessions until they say a doctor has cleared them. Yes to symptoms also says to call emergency services if it's happening now |
| Not now | Strength and steady cardio; no intervals until answered |

After 14 days or more off, everyone is asked what kept them away.

| Answer | What happens |
|---|---|
| Life got busy | The table above |
| Illness, injury or surgery, not cleared yet | No sessions until they say they've been cleared |
| Illness, injury or surgery, cleared | The next longer tier, and at least the 8 to 16 week one. Areas affected join their injuries. No benchmark sets until the return is done |

## Counts

Settings → "How the plan is working" counts, from the person's own log: sessions, exercises swapped because the lightest weight was too heavy, weights that came down mid-session, increases that went back down, sets that hurt, and soreness. Nothing is sent. They can save or share the text, which has no name, age, weight or dates (`model/counts.ts`).

## Choices made while building

- "Never" is a first-time lifter. "A little" and "lapsed" are novices, "regular" is intermediate. Nothing in setup leads to advanced starting weights.
- The recent weight is one from the last four weeks, so it's taken as current.
- No feedback is picked in advance, because a pre-picked answer would count as one nobody gave.
- A first-time lifter's first session is short: about 7 minutes of a 20-minute plan, since it's one set of each exercise.
- An interval session counts when at least 80% was done, at or under the stage's top effort, with nothing feeling wrong.
- "Sturdy chair, step or couch" was already separate from a workout bench in Settings.
- The five new exercises (`supported_staggered_hinge`, `unloaded_lateral_raise`, `self_resisted_curl`, `unloaded_overhead_press`, `wall_triceps_extension`) haven't been reviewed by a trainer.

## Sources

Checked on 2026-12-24 and 25 from search extracts, not full papers:

- **Body weight and strength:** Zoeller et al. (2008), *Eur J Appl Physiol* 104:701–710, PMID 18648848. 183 women; biceps strength rose with body weight to the power 1.48 at a normal weight and 0.35 above it. Supports a cap in principle. The line it draws is a BMI of 25, not 30, and one muscle.
- **Judging reps left:** Halperin et al. (2022), *Sports Med* 52:377–390, PMID 34542869. 414 people; off by about one rep, on the cautious side.
- **Reps or weight:** Plotkin et al. (2022), *PeerJ* 10:e14142. 43 trained people, 8 weeks; adding reps and adding weight worked about equally well.
- **Rep ranges:** Schoenfeld et al. (2021), *Sports* 9(2):32. Muscle growth is similar across light and heavy weights; strength favours heavier; light sets feel harder.
- **Size of steps:** ACSM (2009), *Med Sci Sports Exerc*, PMID 19204579. 2 to 10% once someone can do one or two reps over target.
- **Intervals in older adults:** Moreira et al. (2026), *J Clin Med* 15(17):6701, PMID 42739706. Helps fitness; harms are reported inconsistently.

Named in the plan but **not confirmed**: detraining (PMID 10949019), ageing and strength (PMID 11320101), youth training (AAP, *Pediatrics* 145(6):e20201011), retraining (doi 10.1111/sms.14724). For the last, the study found was Halonen et al. (2024), doi 10.1111/sms.14739: a 10-week break was made up in about 5 weeks. The plan's number may be a typo.
