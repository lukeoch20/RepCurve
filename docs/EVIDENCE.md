# RepCurve evidence check

Last reviewed: 2026-10-04

**How to read this.** Verdicts are supported, partly supported, not supported or unclear. I found and read the sources through web-search extracts of PubMed, PMC, journal and SportRxiv pages, which show abstract or full-text passages. The sandbox's network policy blocked direct page and PDF fetches, so the quotes are the wording those extracts showed. Before shipping user-facing copy, spot-check the quotes against the papers. "[est]" marks my own engineering estimate. "[unverified]" marks a number I could not confirm in a source. Lines marked **Engine** are design targets drawn from the evidence; no study reported them unless a line says so. Each is followed by a **Built** line saying what the code does today, so the two can be told apart; where they differ, the Built line is what users get. "Sets" means hard sets per muscle per week, counted fractionally: a direct set counts 1 and a set for an assisting muscle counts 0.5, as in Pelland 2026.

---

## 1. Weekly hard sets per muscle
**Claim:** novices ~8–10, intermediates ~12–16, advanced ~16–20+, with diminishing returns.
**Verdict: partly supported.** The concave dose-response is solid. The tiers by training status are a coaching heuristic; no meta-analysis gives optima by training status.
**Numbers:** Schoenfeld 2017: +0.37% muscle size per weekly set. By category: <5 sets 5.4%, 5–9 sets 6.6%, 10+ sets 9.8% [category values from a secondary summary]. Pelland 2026 (67 studies, n=2,058): the square-root model fit hypertrophy best, with a marginal gain of +0.24% per set at a mean of 12.25 sets (95% CrI 0.15–0.33%). Strength flattens much sooner. A secondary extract also reports "no detectable superiority beyond ~31 (hypertrophy) / ~3 (strength) fractional sets/wk" [unverified wording].
**Quote:** "both best fit models suggest diminishing returns, with the diminishing returns for strength being considerably more pronounced."
**Sources:** Pelland JC, Remmert JF, Robinson ZP, Hinson SR, Zourdos MC (2026). The Resistance Training Dose Response: Meta-Regressions Exploring the Effects of Weekly Volume and Frequency on Muscle Hypertrophy and Strength Gains. *Sports Med* 56:481–505. https://doi.org/10.1007/s40279-025-02344-w · Schoenfeld BJ, Ogborn D, Krieger JW (2017). Dose-response relationship between weekly resistance training volume and increases in muscle mass. *J Sports Sci* 35:1073–1082. https://doi.org/10.1080/02640414.2016.1210197
**Engine:** hypertrophy relative effect = (S/10)^0.4 and strength = (S/10)^0.25 [est]. Novice default is 6–10 fractional sets; about 12 is the practical ceiling in 3×20 min.

**Built:** the dose exponents are implemented (packages/engine/src/projection.ts). Weekly targets are 8–10 sets for novices and 12–16 for intermediates (level.ts); the plan explanation reports muscles under target with their numbers. Each week is also capped at half again the top of the target (15 sets for novices, 24 for intermediates, 30 for advanced; `volumeCeiling` in level.ts) [est]: past it the curve is nearly flat for strength and flattening for size, so the planner leaves pairs and rounds out and the session finishes early with a note, rather than piling on sets. Push days press twice in their first two pairs, as pull days row and pull down, so chest and back get the same sets.

Sessions are filled toward what the week is short on (generate.ts `weekChain`, session.ts). The week's lifting days are planned in order; each sees what the days before it planned and keeps room for the main pairs of the days after it. After its opening pairs, a session adds whatever is worth most for the time it takes: another round, the day's next pair, or a pair for the muscles furthest below the target (split days only add pairs for their own muscles). A set is worth 1 below the bottom of the target, 0.5 up to the top, 0.15 up to the ceiling and nothing past it, and calves and arms count for less than the big movers [est]. When the ceiling stops one exercise of a pair, its partner can still do one more set. The volume level steps up with sessions logged: novices are planned as intermediates after 60 strength sessions (16 for someone returning after a break), and regular lifters as advanced after 150 [est].

## 2. Proximity to failure (RIR)
**Claim:** sets at ~0–3 RIR count fully for hypertrophy; strength is less sensitive.
**Verdict: partly supported.** The direction holds and strength is insensitive to RIR. No study measured a "0–3 counts fully" threshold.
**Numbers:** Robinson 2024 (55 hypertrophy and 67 strength studies): hypertrophy rises as sets end closer to failure, and strength is similar across RIR. Refalo 2023: failure vs non-failure ES 0.19 (95% CI 0.00–0.37), a trivial difference. Refalo 2024 RCT: training to failure and stopping at 1–2 RIR gave similar quadriceps growth.
**Quote:** "...the relationship between proximity to failure and strength gain appears to differ from the relationship with muscle hypertrophy, with only the latter being meaningfully influenced by RIR."
**Sources:** Robinson ZP, Pelland JC, Remmert JF, et al. (2024). Exploring the Dose–Response Relationship Between Estimated Resistance Training Proximity to Failure, Strength Gain, and Muscle Hypertrophy: A Series of Meta-Regressions. *Sports Med* 54:2209–2231. https://doi.org/10.1007/s40279-024-02069-2 · Refalo MC, Helms ER, Trexler ET, Hamilton DL, Fyfe JJ (2023). Influence of Resistance Training Proximity-to-Failure on Skeletal Muscle Hypertrophy: A Systematic Review with Meta-analysis. *Sports Med* 53:649–665. https://doi.org/10.1007/s40279-022-01784-y
**Engine:** hypertrophy credit by RIR: 0–2 → 1.0, 3 → 0.9, 4 → 0.75, 5 → 0.6, ≥6 → 0.35 [est]. Strength credit: 1.0 up to RIR 5, then 0.8. Target 1–3 RIR.

**Built:** every set targets 2 RIR. Volume counts planned sets; there is no per-set RIR credit yet.

## 3. Load range
**Claim:** ~30–85% 1RM all build muscle if taken near failure; heavier loads favour strength.
**Verdict: supported.**
**Numbers:** Schoenfeld 2017 (21 studies, ≤60% vs >60% 1RM, all sets to failure): similar hypertrophy, larger 1RM gains with heavy loads. Lopez 2021 network meta-analysis (>15RM, 9–15RM, ≤8RM): no difference in hypertrophy, more strength with high loads. Currier 2023: >80% 1RM maximised strength.
**Quote:** "maximal strength benefits are obtained from the use of heavy loads while muscle hypertrophy can be equally achieved across a spectrum of loading ranges."
**Sources:** Schoenfeld BJ, Grgic J, Ogborn D, Krieger JW (2017). Strength and Hypertrophy Adaptations Between Low- vs. High-Load Resistance Training: A Systematic Review and Meta-analysis. *J Strength Cond Res* 31:3508–3523. https://doi.org/10.1519/JSC.0000000000002200 · Lopez P, et al. (2021). Resistance Training Load Effects on Muscle Hypertrophy and Strength Gain: Systematic Review and Network Meta-analysis. *Med Sci Sports Exerc* 53:1206–1216. PMC8126497
**Engine:** count sets of 6–30 reps at ≤3 RIR as hypertrophy-effective regardless of load. For the e1RM projection, weight sets by rep count: ≤10 reps → 1.0, 11–20 → 0.85, >20 → 0.7 [est]. Light dumbbells will push lower-body sets toward 20+ reps.

**Built:** rep ranges are 8–15 (novice) or 6–12 for paired dumbbells, 8–20 for bodyweight, and 6–12 per side for one-sided loaded work (6–15 bodyweight). Ranges widen up to 30 reps (12 per side for one-sided work, which takes twice as long) when dumbbells run out. e1RM estimates are not yet weighted by rep count.

## 4. Frequency
**Claim:** frequency matters mainly as a way to distribute volume.
**Verdict: supported for hypertrophy.** Strength shows a small independent benefit from frequency.
**Numbers:** Schoenfeld 2016 (not volume-equated): 2×/wk ES 0.49 vs 1×/wk ES 0.30. Schoenfeld 2019 (25 volume-equated trials): no meaningful effect. Grgic 2018: strength ES 0.74, 0.82, 0.93 and 1.08 for 1, 2, 3 and 4+ days per week, but no effect when volume is equated. Pelland 2026: the frequency effect is "compatible with negligible" for hypertrophy and positive with diminishing returns for strength.
**Quote:** "resistance training frequency does not significantly or meaningfully impact muscle hypertrophy when volume is equated"
**Sources:** Schoenfeld BJ, Grgic J, Krieger J (2019). How many times per week should a muscle be trained to maximize muscle hypertrophy? *J Sports Sci* 37:1286–1295 (vuir.vu.edu.au/38370) · Grgic J, Schoenfeld BJ, Davies TB, et al. (2018). Effect of Resistance Training Frequency on Gains in Muscular Strength: A Systematic Review and Meta-Analysis. *Sports Med* 48:1207–1220. https://doi.org/10.1007/s40279-018-0872-x
**Engine:** train each muscle in at least 2 of the 3 sessions. Hypertrophy frequency multiplier is 1.0. Strength at 3×/wk gets 1.03× the 2×/wk value [est].

**Built:** three full-body variants rotate the movement pairs across the week; a pattern the user cannot do is replaced by another movement and named in the plan explanation. There is no frequency multiplier.

## 5. Rest intervals
**Claim:** longer rest (~2–3 min) beats short rest (~1 min).
**Verdict: partly supported.** For hypertrophy the benefit is small and levels off near 90 s. Rest matters more for trained lifters' strength.
**Numbers:** Singer 2024 (9 studies): small benefit of resting >60 s and no appreciable difference beyond 90 s. Schoenfeld 2016 (trained men): 3 min beat 1 min for 1RM and thigh thickness. Grgic 2018: in untrained people, short to moderate rest is enough for strength.
**Quote:** "small hypertrophic benefit to employing inter-set rest interval durations >60 s... did not detect appreciable differences in hypertrophy when resting >90 s".
**Sources:** Singer A, et al. (2024). Give it a rest: a systematic review with Bayesian meta-analysis on the effect of inter-set rest interval duration on muscle hypertrophy. *Front Sports Act Living* 6:1429789. https://doi.org/10.3389/fspor.2024.1429789 · Schoenfeld BJ, Pope ZK, et al. (2016). Longer Interset Rest Periods Enhance Muscle Strength and Hypertrophy in Resistance-Trained Men. *J Strength Cond Res* 30:1805–1812. PMID 26605807
**Engine:** keep at least 90 s between sets for the same muscle; superset pairing achieves this. A set with less than 60 s of same-muscle rest gets 0.9 credit [est].

**Built:** the user sets the rest after each round (default 60 s) and the switch time inside a round (default 20 s); with a pair, same-muscle sets are about 2 minutes apart. There is no short-rest credit rule.

## 6. Supersets / time-efficient methods
**Claim:** supersets keep most of the stimulus per minute.
**Verdict: supported** for antagonist or upper/lower pairs.
**Numbers:** Zhang 2025 meta-analysis: similar repetitions and volume load in shorter sessions (efficiency SMD 1.74), with higher lactate and effort ratings. Burke 2025 RCT: same gains with sessions 36% shorter. Iversen 2021: supersets, drop sets and rest-pause roughly halve session time.
**Quote:** "reducing session duration without compromising training volume, muscle activation, perceived recovery, or chronic adaptations in maximal strength, strength endurance, and muscle hypertrophy."
**Sources:** Zhang X, Weakley J, Li H, Li Z, García-Ramos A (2025). Superset Versus Traditional Resistance Training Prescriptions: A Systematic Review and Meta-analysis... *Sports Med*. https://doi.org/10.1007/s40279-025-02176-8 · Iversen VM, Norum M, Schoenfeld BJ, Fimland MS (2021). No Time to Lift? Designing Time-Efficient Training Programs for Strength and Hypertrophy: A Narrative Review. *Sports Med* 51:2079–2095. https://doi.org/10.1007/s40279-021-01490-1
**Engine:** a superset set counts 1.0. Never pair two exercises that share a prime mover. Plan on 35–50% time savings.

**Built:** enforced. Pairs, including stand-ins for a missing pattern, never share a prime mover; superset sets count 1.0.

## 7. Minimum effective dose
**Claim:** one hard set 2–3×/week produces meaningful strength gains.
**Verdict: supported.** Strongest data are in trained men; for the general population it is supported qualitatively.
**Numbers:** Androulakis-Korakakis 2020 (8–12 wk): one set 2–3×/wk raised 1RM by 12.1 kg overall (95% CI 8.2–16.0), squat +17.5 kg and bench +8.3 kg. Krieger 2009: 2–3 sets gave 46% more strength gain than 1 set. Nuzzo 2024: once-a-week and single-set training have the best support among minimal doses.
**Quote:** "...a single set of 6–12 repetitions with loads ranging from approximately 70–85% 1RM 2–3 times per week... can produce suboptimal, yet significant increases in SQ and BP 1RM strength".
**Sources:** Androulakis-Korakakis P, Fisher JP, Steele J (2020). The Minimum Effective Training Dose Required to Increase 1RM Strength in Resistance-Trained Men: A Systematic Review and Meta-Analysis. *Sports Med* 50:751–765. https://doi.org/10.1007/s40279-019-01236-0 · Nuzzo JL, et al. (2024). Resistance Exercise Minimal Dose Strategies for Increasing Muscle Strength in the General Population: an Overview. *Sports Med*. PMID 38509414
**Engine:** floor of 1 hard set per muscle in each of ≥2 sessions. At 2–3 sets/wk, project about 0.7× of the 10-set strength gain and 0.55× of the hypertrophy gain [model-derived].

**Built:** not enforced as a floor. The plan explanation names movement patterns the week misses and volume gaps, with numbers.

## 8. Long muscle lengths / full ROM
**Claim:** training at long lengths or full ROM is at least as good.
**Verdict: partly supported.** Full ROM is at least as good as partial ROM. Long-length variants sometimes do better, but the whole-muscle effect is small.
**Numbers:** Wolf 2023: SMD 0.12 (95% CI −0.02 to 0.26) in favour of full ROM. Maeo 2021: seated leg curl grew the hamstrings +14% vs +9% for prone. Maeo 2023: overhead extension grew the triceps +19.9% vs ~+13.5–13.9% in a neutral arm position (sources disagree on the decimal). Pedrosa 2022: lengthened partials beat full ROM for distal quadriceps growth in untrained women.
**Quote:** "The main model revealed a trivial SMD (0.12; 95% CI: –0.02, 0.26) in favour of full ROM compared to partial ROM."
**Sources:** Wolf M, Androulakis-Korakakis P, Fisher J, Schoenfeld B, Steele J (2023). Partial Vs Full Range of Motion Resistance Training: A Systematic Review and Meta-Analysis. *Int J Strength Cond* 3(1) (journal.iusca.org/index.php/Journal/article/view/182) · Maeo S, et al. (2021). Greater Hamstrings Muscle Hypertrophy but Similar Damage Protection after Training at Long versus Short Muscle Lengths. *Med Sci Sports Exerc*. https://doi.org/10.1249/MSS.0000000000002523
**Engine:** default to full ROM and prefer long-length exercises (RDL, deep goblet squat, overhead extension, incline curl). Projection multiplier stays 1.0, with no bonus.

## 9. Deloads
**Claim:** deloads can be reactive or scheduled.
**Verdict: unclear.** Nothing shows scheduled deloads help novices, and short breaks cost little.
**Numbers:** Coleman 2024 (trained lifters, 1 wk off mid-programme): same hypertrophy, slightly less lower-body strength. Untrained RCT (Sci Rep 2026): reduced-volume weeks 4 and 8 made no difference. Bell 2024 survey: athletes deload ~6 days every 5.6 ± 2.3 weeks. Bell 2023 Delphi: deloads can be pre-planned, autoregulated, or both.
**Quote:** "...appears to negatively influence measures of lower body muscle strength but has no effect on lower body hypertrophy..." (Coleman)
**Sources:** Coleman M, Burke R, Augustin F, et al. (2024). Gaining more from doing less? The effects of a one-week deload period during supervised resistance training on muscular adaptations. *PeerJ* 12:e16777. https://doi.org/10.7717/peerj.16777 · Bell L, et al. (2023). Integrating Deloading into Strength and Physique Sports Training Programmes: An International Delphi Consensus Approach. *Sports Med Open* 9:87. https://doi.org/10.1186/s40798-023-00633-0
**Engine:** reactive deload when e1RM stalls on ≥2 lifts for 2 sessions or recovery is poor: half the sets, same load, RIR 3–4. Optional scheduled deload every 8–10 weeks. A deload week counts as 0.5 training week in projections [est].

**Built:** a different trigger. When at least half the sets in each of the last 3 strength sessions were grinders (0 RIR, or below the range when an easier option exists), the next week's strength sessions drop one round and one dumbbell step. Pain overrides a deload or comeback. Projections do not discount deload weeks.

**Built (planned deloads):** past the novice stage, a light week is also due after 8 weeks of training for intermediates and 6 for advanced lifters (one per exercise block), counted in strength sessions. Inside Bell 2024's 5.6 ± 2.3 weeks and the 8–10 week option above. Novices stay reactive only, as nothing shows scheduled deloads help them. A reactive deload, or a break of 14+ days, restarts the count. The banner tells a planned week apart from a reactive one.

## 10. Novices progress on almost anything; double progression
**Verdict: supported.**
**Numbers:** Currier 2023 (178 strength studies, n=5,097): every prescription beat control. Plotkin 2022: adding reps and adding load gave similar results (muscle thickness +6.7–12.9% in both groups; strength difference 2.0 kg with a CI crossing 0). ACSM 2009: raise the load 2–10% when the lifter exceeds the target by 1–2 reps in two consecutive sessions.
**Quote:** "All resistance training prescriptions were superior to control for muscle strength and hypertrophy".
**Sources:** Currier BS, et al. (2023). Resistance training prescription for muscle strength and hypertrophy in healthy adults: a systematic review and Bayesian network meta-analysis. *Br J Sports Med*. https://doi.org/10.1136/bjsports-2023-106807 · Plotkin D, et al. (2022). Progressive overload without progressing load? The effects of load or repetition progression on muscular adaptations. *PeerJ* 10:e14142. https://doi.org/10.7717/peerj.14142
**Engine:** double progression. Once every set hits the top of the rep range at ≤2 RIR in two consecutive sessions, move up the smallest dumbbell step. If that step is more than 10% of the load, add reps, sets or tempo first.

**Built:** a simpler rule. One session with every set at the top of the range and average RIR at or above target moves to the next owned dumbbell when the e1RM says the bottom of the range is reachable there; otherwise to a harder variant; otherwise more reps (then slower tempo once maxed). Two too-hard sessions in a row step down. docs/PLAN.md section 4 describes the same rule.

## 11. "Exercise snacks" / short frequent sessions
**Verdict: partly supported.** Splitting a matched weekly volume into shorter sessions is fine. Aerobic exercise snacks improve fitness. Evidence for very short resistance "snacks" is still emerging.
**Numbers:** Arazi 2021 (volume-equated): 4 sessions/wk raised upper-body 1RM more than 2 sessions/wk. Rodríguez 2025: exercise snacks improved cardiorespiratory fitness in inactive adults (g=1.37). Schoenfeld 2019: see #4.
**Quote:** "Exercise snacks significantly improved cardiorespiratory fitness in adults (g=1.37, 95% CI 0.58 to 2.17; p<0.005)."
**Sources:** Rodríguez MÁ, Quintana-Cepedal M, Cheval B, et al. (2025). Effect of exercise snacks on fitness and cardiometabolic health in physically inactive individuals: systematic review and meta-analysis. *Br J Sports Med*. https://doi.org/10.1136/bjsports-2025-110027 · Arazi H, et al. (2021). Effects of different resistance training frequencies on body composition and muscular performance adaptations in men. *PeerJ* 9:e10537. https://doi.org/10.7717/peerj.10537
**Engine:** allow 2×10-min splits with no penalty when weekly hard sets match. Snacks do not replace weekly volume.

## 12. RIR-based e1RM
**Verdict: partly supported.** Epley is reasonable at low to moderate reps. Self-rated RIR runs about one rep low and gets noisier further from failure.
**Numbers:** Halperin 2022: people underpredict reps to failure by 0.95 reps (95% CI 0.17–1.73); accuracy is better near failure and at ≤12 reps. Zourdos 2016: novices rated true 1RMs less accurately (RPE 8.96 vs 9.80). Reynolds 2006: predict 1RM from ≤10 reps. Nuzzo 2024: average reps of 4, 8 and 11 at 90%, 80% and 70% 1RM, vs 3.3, 7.5 and 12.9 implied by Epley.
**Quote:** "participants tended to underpredict the number of repetitions to task failure by 0.95 repetitions".
**Sources:** Halperin I, et al. (2022). Accuracy in Predicting Repetitions to Task Failure in Resistance Exercise: A Scoping Review and Exploratory Meta-analysis. *Sports Med* 52:377–390. https://doi.org/10.1007/s40279-021-01559-x · Nuzzo JL, Pinto MD, Nosaka K, Steele J (2024). Maximal Number of Repetitions at Percentages of the One Repetition Maximum... *Sports Med* 54:303–321. https://doi.org/10.1007/s40279-023-01937-7
**Engine:** e1RM = w·(1+(reps+RIRadj)/30), using only sets where reps+RIRadj ≤ 12. RIRadj is the reported RIR plus 1 when the reported value is 2–4 during the first 8 weeks, and plus 0.5 after that. Ignore sets with reported RIR ≥5. Smooth with an EWMA (α≈0.3) [est].

**Built:** not yet. e1RM is Epley on reps plus reported RIR, capped at 30 (packages/shared/src/formulas.ts), with the first exposure of each exercise ignored for recalibration.

## 13. Lapsed lifters regain faster
**Verdict: supported** for regaining previous levels. Nothing shows faster gains beyond the previous peak.
**Numbers:** Staron 1991: 6 weeks of retraining restored what 20 weeks had built, about a 3× speed-up. Halonen 2024 (untrained, age 32 ± 5): after a 10-week break, the pre-break level came back in 5 weeks, about 2×. Seaborne 2018: lean mass rose more on reloading. Psilander 2019: retraining did not boost hypertrophy.
**Quote:** "after only five weeks of re-training, the pre-break level had already been reached." (University of Jyväskylä release on Halonen 2024)
**Sources:** Halonen EJ, et al. (2024). Does Taking a Break Matter—Adaptations in Muscle Strength and Size Between Continuous and Periodic Resistance Training. *Scand J Med Sci Sports* 34:e14739. https://doi.org/10.1111/sms.14739 · Staron RS, et al. (1991). Strength and skeletal muscle adaptations in heavy-resistance-trained women after detraining and retraining. *J Appl Physiol* 70:631–640. https://doi.org/10.1152/jappl.1991.70.2.631
**Engine:** speed-up factor 2.0 (range 1.5–3), applied only until the previous best is restored [est].

**Built:** a smaller, time-limited boost: ×1.4 to week 12, easing to ×1.15 (strength) and ×1.1 (muscle) by week 26. There is no previous-best check yet.

## 14. Sex differences
**Verdict: supported.**
**Numbers:** Roberts 2020: no sex difference in hypertrophy (ES 0.07, P=0.31) or lower-body strength (ES −0.21, P=0.20). Women gained more relative upper-body strength (ES −0.60 ± 0.16, P=0.002). Refalo 2025: relative growth differed by only 0.69% (95% HDI −1.50 to 2.88), while absolute growth favoured men (SMD 0.19).
**Quote:** "...similar effect sizes for hypertrophy and lower-body strength, but females had a larger effect for relative upper-body strength."
**Sources:** Roberts BM, Nuckols G, Krieger JW (2020). Sex Differences in Resistance Training: A Systematic Review and Meta-Analysis. *J Strength Cond Res* 34:1448–1460. https://doi.org/10.1519/JSC.0000000000003521 · Refalo MC, Nuckols G, Galpin AJ, et al. (2025). Sex differences in absolute and relative changes in muscle size following resistance training in healthy adults... *PeerJ* 13:e19042. PMID 40028215
**Engine:** multipliers on % change for women: hypertrophy 1.0, upper-body strength 1.3 [est from ES], lower-body strength 1.0.

**Built:** not yet; women and men get the same multipliers.

## 15. Age
**Verdict: partly supported / unclear.** Relative strength gains largely hold up with age, and hypertrophy is modestly blunted. No paper quantifies 40–65 vs younger cleanly.
**Numbers:** Ahtiainen 2016 (n=287, ages 19–78, 20–24 wk): strength +21.1 ± 11.5%, muscle size +4.8 ± 6.1%, and "age and sex did not affect the RT responses". Peterson 2010 (age >50): strength +24–33% depending on the exercise. Peterson 2011: +1.1 kg lean body mass over about 20.5 wk, with less gain in older people.
**Quote:** "Meta-regression revealed that higher-volume interventions were associated with significantly greater increases in lean body mass, whereas older individuals experienced less increase." (Peterson 2011)
**Sources:** Ahtiainen JP, Walker S, et al. (2016). Heterogeneity in resistance training-induced muscle strength and mass responses in men and women of different ages. *Age* 38:10. PMC5005877 · Peterson MD, Sen A, Gordon PM (2011). Influence of resistance exercise on lean body mass in aging adults: a meta-analysis. *Med Sci Sports Exerc* 43:249–258. PMC2995836
**Engine:** multipliers on % gain: age 40–65 → 0.9 for hypertrophy and 1.0 for strength; age 65+ → 0.75 for hypertrophy and 0.85 for strength [est, low confidence].

**Built:** implemented as stated (projection.ts).

---

## 16. Stretching and mobility (added 2026-11-10)

**How this section was read.** Like the rest, through web-search extracts, with one more limit: PubMed, PMC, Europe PMC and Crossref could not be opened from the build environment at all, so every quote is the wording an extract showed and none was checked on the page. The numbers listed under "Verify first" at the end are not used in the app. The app's own wording is `MOBILITY_FACTS` and `MOBILITY_SOURCES` in `packages/exercises/src/mobility.ts`, shown under Plan, Mobility, "What stretching does, and what it doesn't".

### 16.1 Regular static stretching increases range of motion
**Claim:** stretching for several weeks improves flexibility; 30-second holds are enough; total weekly time matters more than the length of a hold.
**Verdict: supported.** How many days a week is best is unresolved.
**Numbers:** Konrad 2024 (77 studies, 186 effect sizes, at least 2 weeks): ES −1.002 (95% CI −1.165 to −0.840; the sign is a coding convention), which the authors call moderate. Ingram 2025 (189 studies, 6,654 adults): chronic g = 0.96 (0.84–1.09), larger with poor baseline flexibility. Bandy 1994 (57 adults): 30 s and 60 s holds beat 15 s and none, and did not differ. Bandy 1997 (93 adults, 5 days a week for 6 weeks): no gain from 60 s over 30 s, or from three times a day over once. Feland 2001 (62 people aged 65–97): 60 s holds gained 2.4° a week against 1.3° for 30 s, the one trial where longer did better. Thomas 2018 (23 articles): time per week matters, time per session does not. Single trials put six weeks of hamstring stretching at +5° to +11°.
**Days a week:** the Delphi panel (Warneke 2025) recommends daily stretching for the most range and Thomas 2018 favours 5 or more days; Konrad 2024 and Ingram 2025 found no effect of frequency; Marques 2009 (31 adults) found three days a week better than one and equal to five. The two meta-regressions are far larger, but they compare between studies.
**Quote:** "No increase in flexibility occurred when the duration of stretching was increased from 30 to 60 seconds or when the frequency of stretching was increased from one to three times per day." (Bandy 1997) · "neither volume, intensity, nor frequency of stretching were found to play a significant role in ROM yields." (Konrad 2024)
**Sources:** Konrad A, Alizadeh S, Daneshjoo A, et al., Behm DG (2024). Chronic effects of stretching on range of motion with consideration of potential moderating variables: A systematic review with meta-analysis. *J Sport Health Sci* 13(2):186–194. https://doi.org/10.1016/j.jshs.2023.06.002 · Ingram LA, Tomkinson GR, d'Unienville NMA, et al. (2025). Optimising the Dose of Static Stretching to Improve Flexibility: A Systematic Review, Meta-analysis and Multivariate Meta-regression. *Sports Med* 55(3):597–617. https://doi.org/10.1007/s40279-024-02143-9 · Bandy WD, Irion JM (1994). *Phys Ther* 74(9):845–850. PMID 8066111 · Bandy WD, Irion JM, Briggler M (1997). *Phys Ther* 77(10):1090–1096. PMID 9327823 · Feland JB, et al. (2001). *Phys Ther* 81(5):1110–1117. PMID 11319936 · Thomas E, Bianco A, Paoli A, Palma A (2018). *Int J Sports Med* 39(4):243–254. PMID 29506306 · Marques AP, et al. (2009). *Braz J Med Biol Res* 42(10):949–953 · Warneke K, Thomas E, Blazevich AJ, et al., Wilke J (2025). Practical recommendations on stretching exercise: A Delphi consensus statement of international research experts. *J Sport Health Sci* 14:101067. https://doi.org/10.1016/j.jshs.2025.101067

**Built:** the hips block holds each stretch 2 × 30 s a side at level 1 and 2 × 45 s at levels 2 and 3, three sessions a week: 3 and 4.5 minutes a week per stretched muscle. That is inside the range that has worked in trials (Bandy 1997 used 2.5 minutes a week) and below the most anyone recommends; a test holds each stretch between 2.5 and 10 minutes a week. Levels add total time, not harder stretching. The app says three sessions a week is "enough to work in studies, not the most you could do", and promises no number of degrees.

### 16.2 Type of stretching, and slow mobility drills
**Verdict: held stretches supported; drills unclear.** Static and PNF stretching beat ballistic and dynamic stretching for long-term range in the largest meta-analysis (Konrad 2024, subgroup p = 0.01), and PNF is not reliably better than static (Lempke 2018: four of five studies found no difference). No multi-week trial of controlled drills (hip circles, 90/90 switches, rock-backs) turned up; the one trial of controlled articular rotations measured a single session. One trial tested whether more hip range shows up in movement: it did not (Moreside and McGill 2013, 24 young men, seen through a database summary).
**Quote:** "proprioceptive neuromuscular facilitation and static stretching produced greater ROM than did ballistic/dynamic stretching" (Konrad 2024) · "no evidence of increased hip ROM used during functional movement testing" (Moreside and McGill 2013)
**Sources:** Konrad 2024 (above) · Lempke L, Wilkinson R, Murray C, Stanek J (2018). *J Sport Rehabil* 27(3):289–294. PMID 28182516 · Moreside JM, McGill SM (2013). Improvements in hip flexibility do not transfer to mobility in functional movement patterns. *J Strength Cond Res* 27(10):2635–2643

**Built:** every routine has slow drills, described as practice at moving a joint under control. The app says their effect on range over weeks "has barely been studied" and that held stretches have the stronger evidence. The last level of the hips block adds squats that use the range, and the app says why.

### 16.3 Lifting through a full range also improves flexibility
**Verdict: supported for loaded lifting, not for bodyweight work.** "No significant difference" from stretching is not proof the two are equal.
**Numbers:** Alizadeh 2023 (55 studies): resistance training against control ES 0.73; against stretching ES 0.08 (p = 0.79); bodyweight-only training gave no significant gain. Afonso 2021 (11 trials, n = 452): ES −0.22 (95% CI −0.55 to 0.12).
**Quote:** "As resistance training with external loads can improve range of motion, stretching prior to or after resistance training may not be necessary to enhance flexibility." (Alizadeh 2023)
**Sources:** Alizadeh S, Daneshjoo A, Zahiri A, et al., Behm DG (2023). Resistance Training Induces Improvements in Range of Motion: A Systematic Review and Meta-Analysis. *Sports Med* 53(3):707–722. https://doi.org/10.1007/s40279-022-01804-x · Afonso J, Ramirez-Campillo R, Moscão J, et al. (2021). Strength Training versus Stretching for Improving Range of Motion: A Systematic Review and Meta-Analysis. *Healthcare* 9(4):427. https://doi.org/10.3390/healthcare9040427

**Built:** mobility is offered as extra, never required, and the app says extra stretching is optional where workouts already take a joint through its range. The bridges and leg raises the routines borrow from the exercise library are there as light strength work and are not credited with flexibility; a session leaves one out when the week's workouts already train that movement (`buildMobilityPlan`).

### 16.4 Injury
**Verdict: not supported** for injuries overall. A reduction in muscle strains is contested.
**Numbers:** Lauersen 2014 (25 trials, 26,610 people): stretching RR 0.963 (0.846–1.095); strength training RR 0.315 (0.207–0.480). Pope 2000 (1,538 recruits): HR 0.95 (0.77–1.18). Jamtvedt 2010 (2,377 adults): all injuries HR 0.97 (0.84–1.13); muscle, ligament and tendon injuries HR 0.75 (0.59–0.96), a secondary outcome of an unblinded trial. Yeung 2011 (Cochrane, runners and recruits): RR 0.85 (0.65–1.12). Takeuchi 2024 reports fewer muscle injuries (OR 0.37, I² 63%) and has been formally challenged.
**Quote:** "The panel does not recommend stretching for injury prevention in general." (Warneke 2025)
**Sources:** Lauersen JB, Bertelsen DM, Andersen LB (2014). *Br J Sports Med* 48(11):871–877. https://doi.org/10.1136/bjsports-2013-092538 · Pope RP, Herbert RD, Kirwan JD, Graham BJ (2000). *Med Sci Sports Exerc* 32(2):271–277. PMID 10694106 · Jamtvedt G, Herbert RD, Flottorp S, et al. (2010). *Br J Sports Med* 44(14):1002–1009 · Yeung SS, Yeung EW, Gillespie LD (2011). *Cochrane Database Syst Rev* (7):CD001256 · Warneke 2025 (above)

**Built:** no injury-prevention claim anywhere. The app says stretching "hasn't been shown to lower your overall risk of injury".

### 16.5 Soreness and recovery
**Verdict: not supported.**
**Numbers:** Herbert 2011 (Cochrane, 12 trials): soreness a day later −0.52 points of 100 with stretching before exercise and −1.04 after. Afonso 2021 (11 trials, n = 229): no effect on soreness at 24, 48 or 72 hours; strength recovery ES −0.08 (−0.54 to 0.39). Zhang 2025 (15 studies): soreness SMD −0.06 (−0.32 to 0.19).
**Quote:** "stretching does not produce clinically important reductions in delayed-onset muscle soreness in healthy adults" (Herbert 2011)
**Sources:** Herbert RD, de Noronha M, Kamper SJ (2011). Stretching to prevent or reduce muscle soreness after exercise. *Cochrane Database Syst Rev* (7):CD004577. https://doi.org/10.1002/14651858.CD004577.pub3 · Afonso J, et al. (2021). *Front Physiol* 12:677581. https://doi.org/10.3389/fphys.2021.677581 · Zhang, Chen, Xing (2025). *Front Physiol*, article 1674871. https://doi.org/10.3389/fphys.2025.1674871

**Built:** no soreness or recovery claim; the app says it doesn't meaningfully reduce either. Posture is treated the same way (Warneke 2024, 23 studies: no change after one session or after weeks. *Sports Med Open*. https://doi.org/10.1186/s40798-024-00733-5).

### 16.6 Long holds right before lifting
**Verdict: supported, and small.** The loss depends on dose, shows in tests done within minutes, and disappears when a dynamic warm-up follows.
**Numbers:** Kay and Blazevich 2012 (106 articles): under 30 s in total −1.1%, 30–45 s −1.9% (not significant), 60 s or more a likely reduction. Behm 2016: −4.6% with 60 s or more per muscle against −1.1% with less. Simic 2013: strength −5.4%, power −1.9%. Warneke and Lohmann 2024 (83 studies): maximal strength ES −0.21, and no negative effect on jumping or sprinting.
**Quote:** "greater performance deficits with ≥60 s (-4.6%) than with <60 s (-1.1%) SS per muscle group" (Behm 2016)
**Sources:** Kay AD, Blazevich AJ (2012). Effect of acute static stretch on maximal muscle performance: a systematic review. *Med Sci Sports Exerc* 44(1):154–164. PMID 21659901 · Behm DG, Blazevich AJ, Kay AD, McHugh M (2016). *Appl Physiol Nutr Metab* 41(1):1–11. https://doi.org/10.1139/apnm-2015-0235 · Simic L, Sarabon N, Markovic G (2013). *Scand J Med Sci Sports* 23(2):131–148. PMID 22316148 · Warneke K, Lohmann LH (2024). *J Sport Health Sci* 13(6):805–819. https://doi.org/10.1016/j.jshs.2024.05.002

**Built:** the hips block says "after a workout or on a day off", Today says "Your workout comes first", and the wind-down routine says "Better after lifting than right before it". Nothing stops someone doing a session first. Behm 2016 also gives the "one session's extra range typically lasts under 30 minutes" the app quotes.

### 16.7 How hard to stretch
**Verdict: partly supported.** No convincing evidence that stretching into pain gains more than stretching to discomfort; evidence of harm is sparse either way.
**Numbers:** Muanjai 2017 (22 women): no acute advantage of stretching to pain. Bryant 2023 (18 studies): 8 of 16 found more range at higher intensity. Intensity did not moderate gains in Konrad 2024 or Ingram 2025. ACSM (Garber 2011): stretch to "tightness or slight discomfort".
**Quote:** "Stretching to the point of pain had no acute advantages over stretching to the discomfort point." (Muanjai 2017)
**Sources:** Muanjai P, et al. (2017). The acute benefits and risks of passive stretching to the point of pain. *Eur J Appl Physiol* 117(6):1217–1226. https://doi.org/10.1007/s00421-017-3608-y · Bryant J, Cooper DJ, Peters DM, Cook MD (2023). *J Funct Morphol Kinesiol* 8(2):37. https://doi.org/10.3390/jfmk8020037

**Built:** the copy asks for "a firm pull or mild discomfort" you can breathe through. "Something hurts" pauses the session first, then offers stopping the drill, easing off or ending; after a drill is stopped for pain, the next one waits for a tap [est].

### 16.8 What fades, and what keeps it
**Verdict: partly supported.** Some range is lost within weeks of stopping, usually not all. What maintains it rests on single small trials.
**Numbers:** Konrad 2025 (13 studies, 556 people): training ES 0.93; from the end of training to 2–6 weeks later −0.41; against baseline still 0.55. Willy 2001 lost everything in four weeks; Rancour 2009 held hip range with 2–3 days a week.
**Quote:** "Chronic gains in ROM are maintained above baseline levels after stretching training cessation." (Konrad 2025)
**Sources:** Konrad A, et al. (2025). Detraining Effects Following Chronic Stretching Training on Range of Motion: A Systematic Review and Meta-Analysis. *Sports Med Open* 11:141. https://doi.org/10.1186/s40798-025-00935-5

**Built:** the app says range "isn't permanent". After the block's 18 sessions it asks the person to look back and choose another six weeks or to finish; it prescribes no maintenance schedule. A block picked up after 14 or more days away eases back one level [est].

### 16.9 Who should take care
**Verdict: unclear.** No trial-based list of who shouldn't stretch exists for healthy adults; what exists is professional guidance.
**Quote:** "A mild pulling feeling during a stretch is normal. Sharp or stabbing pain or joint pain means you should stop, you're stretching too far." (American Heart Association) · "Do not bounce your stretches. Ballistic (bouncy) stretching can cause injury." (AAOS OrthoInfo)
**Sources:** heart.org, "Flexibility Exercise (Stretching)" · orthoinfo.aaos.org, "Warm Up, Cool Down and Be Flexible" · ehlers-danlos.com, "Physical Therapy", which lists repeated or excessive stretching as a factor in joint instability

**Built:** "When to take care" in the app, labelled as guidance that no trial has tested. Which drill bothers which area (`avoidWith`), its gentler stand-in and the advice for doing it with a sore area (`ease`) are my own judgement [est], driven by the areas in the person's profile. Any drill can be left out for good. The lying hamstring stretch says to leave it out if it hurts at the sit bone. These sessions are general fitness guidance; nothing in them is offered as treatment.

### Not from the evidence
The choice of drills, their order and their rep counts; the three levels; six weeks and 18 sessions as the block (six weeks is a common trial length, and length was not a moderator in Ingram 2025); the 10-second get-ready, 5-second changeover and 10- or 20-second rests that hands-free runs on (otherwise each hold waits for a tap on Start); a block session counting when half its work is done; recorded time capped at three times the planned length. All [est].

### Verify first
Not used in the app until read in the paper itself: the Delphi panel's exact dose for the most range (the journal extract says 2–3 sets daily of 30–120 s, a press release says three sets of 120 s); whether Ingram 2025's "no additional benefit observed beyond 4 min per session or 10 min per week" is per muscle group; how many trials Takeuchi 2024 pooled and what the published critique says; what moderated retention in Konrad 2025; which way the sign runs in Afonso 2021.

---

## 17. One number for overall strength (added 2026-12-31)
**Claim:** many lifts can be combined into one score of general strength, relative to body weight.
**Verdict: partly supported.** Strength tests share a common factor, and scaling strength by body mass is standard. No study validates this particular score, or any score built from a changing mix of home and gym lifts.
**Numbers:** In 60 older women, eight strength tests loaded 0.716–0.916 on a single factor, and tests averaged as z-scores represented general strength at one point in time; tests of the same joint agreed more. An older Japanese factor study put the general factor at about 39% of what the tests share. Jaric 2002 recommends dividing force by body mass^0.67. The best exponent varies: 0.35–1.22 by lift and sex in one small 1RM study (n = 22), and lower with more body fat. Murphy & Koehler 2022: lifting in an energy deficit impaired lean-mass gains (ES −0.57, p = 0.02) but not detectably strength (ES −0.31, p = 0.28), so strength for body weight can be expected to rise while losing weight.
**Not used:** Wilks, DOTS and IPF GL compare lifters on a squat, bench and deadlift total, which most people here don't do.
**Sources:** https://pmc.ncbi.nlm.nih.gov/articles/PMC7745912 (common factor, older women) · Jaric S (2002). Muscle strength testing: use of normalisation for body size. *Sports Med* 32(10), https://doi.org/10.2165/00007256-200232100-00002 · https://pubmed.ncbi.nlm.nih.gov/18172672/ (exponents and body fat) · https://www.scielo.br/j/rbcdh/a/83YpqKNc9NrpDpsb487YVwQ/ (exponents by lift) · Murphy C, Koehler K (2022). Energy deficiency impairs resistance training gains in lean mass but not strength. *Scand J Med Sci Sports*, PMID 34623696. Read through search extracts, not the papers.

**Built:** `apps/web/src/model/strength.ts`. Each main lift is compared with itself (e1RM as in section 12), loads divided by body weight^(2/3), and changes averaged on a log scale with the six movement patterns equal. Bodyweight moves count by reps. 100 is the start. Exercises and movements join and leave the average without moving it: one not done for 100 sessions of its type (24 of any type for a movement) stops being averaged in. Equal weights, those counts, the better of the last two sessions, and leaving out isolation, core, bands, assisted moves, deloads and comebacks are all [est]. Only sets with 2 or fewer reps left set a level: on simulated lifters who gained nothing, taking "3+" at face value read 24–56% stronger after 26 weeks, because first weights start light; with the rule it reads 0%. The cost is that gains made before a lift's second real effort (fifth when it joins others of its type) aren't seen. Limits, from 200 simulated lifters a year: with constant strength and 4% noise the score averages 100 (90% of them 95–105); swapping every exercise every 6 weeks, each learned for 8%, reads up to about 11% high; a real 30% gain reads about 29% with the same exercises and about 20% when they're all swapped that often.

---

## Appendix: sources behind priors.json not cited above
- **Strength, untrained:** Ahtiainen 2016 (above): leg-press 1RM +21.1 ± 11.5% (range −8 to +60%) after 20–24 weeks at 2×/wk; ~7% low responders for strength and ~30% for muscle size. ACSM (2009). Progression models in resistance training for healthy adults. *Med Sci Sports Exerc* 41:687–708, https://doi.org/10.1249/MSS.0b013e3181915670. It reports strength gains of "approximately 40% in untrained, 20% in moderately trained, 16% in trained, 10% in advanced" over 4 wk–2 yr, a figure seen via documents quoting it. Hubal MJ, et al. (2005). Variability in muscle size and strength gain after unilateral resistance training. *Med Sci Sports Exerc* 37:964–972, PMID 15947721: after 12 weeks of arm training, CSA +18.9 ± 9.7% and 1RM gains ranging 0 to +250%.
- **Lean mass:** Benito PJ, Cupeiro R, Ramos-Campo DJ, Alcaraz PE, Rubio-Arias JÁ (2020). A Systematic Review with Meta-Analysis of the Effect of Resistance Training on Whole-Body Muscle Growth in Healthy Adult Males. *IJERPH* 17:1285, https://doi.org/10.3390/ijerph17041285. Muscle mass "increased... by 1.53 kg (95% CI [1.30, 1.76])"; study durations ranged from 2 weeks to 1 year. Untrained men, 8 wk: lean body mass +1.0 to +1.5 kg (*J Strength Cond Res* 2021, PMID 31009427; authors not confirmed).
- **VO2max:** Bouchard C, et al. (1999). Familial aggregation of VO2max response to exercise training: HERITAGE. *J Appl Physiol* 87:1003–1008, PMID 10484570: about +400 mL/min (~17–18%) after 20 wk at 3×/wk, ranging from ~0 to >1 L/min. Milanović Z, Sporiš G, Weston M (2015). *Sports Med* 45:1469–1481, https://doi.org/10.1007/s40279-015-0365-0: +4.9 mL·kg⁻¹·min⁻¹ for continuous training and +5.5 for HIIT vs controls. Montero D, Lundby C (2017). *J Physiol* 595:3377–3387, https://doi.org/10.1113/JP273480: after 6 weeks, non-response was 69%, 40%, 29%, 0% and 0% at 1, 2, 3, 4 and 5 × 60 min/wk. Ramos-Campo DJ, et al. (2021). *Biology* 10:377, https://doi.org/10.3390/biology10050377: circuit resistance training raised VO2max by 6.3%.
- **12-minute test:** Cooper KH (1968). A means of assessing maximal oxygen intake. *JAMA* 203:201–204: r≈0.90 in 115 USAF men, VO2max = (m − 504.9)/44.73. Mayorga-Vega D, et al. (2016). *PLoS One* 11:e0151671, https://doi.org/10.1371/journal.pone.0151671: 12-minute test validity r = 0.78 (95% CI 0.72–0.83).
- **Lean body mass formula:** Boer P (1984). Estimated lean body mass as an index for normalization of body fluid volumes in humans. *Am J Physiol* 247:F632–F636, https://doi.org/10.1152/ajprenal.1984.247.4.F632. Coefficients were confirmed via secondary calculators, not the original PDF.
