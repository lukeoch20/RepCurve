import { notificationsAllowed } from "../platform/native";
import { IS_NATIVE } from "../platform/runtime";
import React, { useMemo, useState } from "react";
import { mobilityMinutes } from "@repcurve/engine";
import { loadUnitsFor } from "@repcurve/shared";
import { ACTIVITY_NAME, cardioLabel, dayLabel, easeBackText, plural } from "../model/format";
import { blockStatus, routinePlan, trainedFamilies } from "../model/mobility";
import { contextFor, exerciseCount, isRegenerated, regenerateToday, timeChoices, todayPlan, weekSlots, weekStreak } from "../model/plan";
import type { Core, SessionRecord } from "../model/types";
import { backupDue } from "../platform/backupReminder";
import { BackupButton } from "./Backup";
import { ReminderPrompt } from "./Reminders";
import { canSuggestInstall, isIOS } from "../platform/install";
import { unlockAudio } from "../platform/device";
import { useStore } from "../store/useAppStore";
import { Art, ChipGrid, Hero, Icon, Logo, Section, Seg, Sheet } from "./common";
import { placesOf } from "../model/equipment";
import { CardioLineup, EffortRuler, Lineup } from "./Lineup";
import { useTip } from "./tips";
import { ChallengeCard } from "./Trophies";
import { badges, monthChallenge, RETURN_GAP_DAYS } from "../model/gamify";
import { WeekStrip } from "./Week";
import { asksAway, asksHealth, healthPending, holdReason } from "../model/health";
import { AwayQuestion, HealthQuestions, OnHold } from "./HealthGate";
import { SoreCheckCard } from "./SoreCheck";
import { MobilityToday } from "./Mobility";

const DAY_MS = 86_400_000;

export function Today(props: { core: Core; history: SessionRecord[] }): React.ReactElement {
  const { core, history } = props;
  const { dispatch, storage } = useStore();
  const [minutes, setMinutes] = useState<number | null>(null);
  const [timeOpen, setTimeOpen] = useState(false);
  const [skipAsk, setSkipAsk] = useState(false);
  // Set when Regenerate found nothing else that fits, so the button can say so instead of doing nothing.
  const [noOther, setNoOther] = useState(false);
  const now = Date.now();
  // Re-plan at least hourly so "days since your last session" (and a comeback) stays current.
  const hour = Math.floor(now / 3_600_000);
  const plan = useMemo(() => todayPlan(core, history, hour * 3_600_000, minutes), [core, history, minutes, hour]);
  // Today's time, from 10 to 60 minutes, stepping only through lengths that change the session.
  const usual = core.profile.minutesPerSession;
  const choices = useMemo(() => timeChoices(core, history, hour * 3_600_000), [core, history, hour]);
  const chosen = minutes ?? usual;
  const setTime = (m: number) => setMinutes(m === usual ? null : m);
  const welcomeTip = useTip("today.welcome");
  const weekTip = useTip("today.week");
  const splitTip = useTip("today.split", plan.kind === "strength" && contextFor(core).split !== "full_body");
  const timeTip = useTip("today.time");
  // Safari can clear a website's data after a week without a visit; a Home Screen app keeps it.
  const remindInstall = storage === "device" && isIOS() && canSuggestInstall() && history.some((r) => !r.skipped);
  const remindBackup = backupDue(storage, history.filter((r) => !r.skipped).map((r) => r.finishedAt), now);
  const { week, slots } = useMemo(() => weekSlots(core, history, hour * 3_600_000), [core, history, hour]);
  const last = [...history].reverse().find((r) => !r.skipped);
  // Days since the last session, once it's been a week or more: coming back gets a warm welcome and a badge.
  const away = last && now - last.finishedAt >= RETURN_GAP_DAYS * DAY_MS ? Math.floor((now - last.finishedAt) / DAY_MS) : null;
  const returnBadge = useMemo(() => {
    if (away === null) return null;
    const next = badges(history, core).find((b) => b.id.startsWith("return-") && !b.earned);
    return next && next.progress && next.progress.have + 1 >= next.progress.need ? next.name : null;
  }, [away, history, core]);
  const streak = weekStreak(history, now);
  // With a mobility block running: a shorter workout that leaves room for its session inside the usual time.
  const mobilityFit = useMemo(() => {
    const block = blockStatus(core, hour * 3_600_000);
    if (!block || block.paused || block.reviewDue || minutes !== null) return null;
    const session = mobilityMinutes(routinePlan(core, block.routine, block.level, trainedFamilies(core, history, hour * 3_600_000)));
    const to = [...choices].reverse().find((m) => m + session <= usual);
    return to === undefined ? null : { minutes: to, usual };
  }, [core, history, hour, minutes, choices, usual]);
  // Something to settle before training: a doctor's go-ahead, the health questions, or what kept them away.
  const gate = holdReason(core) ? <OnHold core={core} /> : asksHealth(core) ? <HealthQuestions /> : asksAway(core, history, plan.kind, now) ? <AwayQuestion /> : null;
  const benchmarks = plan.kind === "strength" && [...plan.supersets.flatMap((s) => s.items)].some((p) => p.benchmarkSet);

  return (
    <div className="stack-lg">
      <div className="mast" ref={welcomeTip}>
        <Logo />
        <span className="link"><Icon name="plan" size={19} /> Week {week}</span>
      </div>

      <Hero
        heading={1}
        eyebrow={`Session ${core.nextIndex + 1}${core.locations ? ` · ${core.locations.at === "gym" ? "Gym" : "Home"}` : ""}`}
        title={<span ref={splitTip}>{plan.name}</span>}
        {...(plan.kind === "cardio" ? { art: "shoe" as const } : {})}
        below={
          gate ? null : (
            <div className="hero-actions">
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  unlockAudio();
                  // App Store app: ask once for notifications, so a rest can call you back to a locked phone.
                  if (IS_NATIVE) void notificationsAllowed(true);
                  dispatch({ type: "start", now: Date.now(), minutes });
                }}
              >
                Start workout
                <Icon name="play" size={19} />
              </button>
              <button type="button" className="btn adjust" ref={timeTip} aria-label={`Today's time: ${chosen} min`} onClick={() => setTimeOpen(true)}>
                <Icon name="clock" size={19} />
                {chosen} min
              </button>
            </div>
          )
        }
      >
        <p className="meta num">
          {plan.kind === "strength"
            ? `about ${Math.round(plan.estimatedMinutes)} min · ${plural(exerciseCount(plan), "exercise")}`
            : `${plan.cardio?.totalMinutes ?? plan.budgetMinutes} min · ${cardioLabel(plan.cardio).toLowerCase()}`}
        </p>
      </Hero>
      {timeOpen ? <TimeSheet core={core} history={history} now={hour * 3_600_000} choices={choices} chosen={chosen} usual={usual} onPick={setTime} onClose={() => setTimeOpen(false)} /> : null}

      {placesOf(core).length === 2 && core.locations ? (
        <div className="field">
          <span className="label">Training at</span>
          <Seg
            label="Training at"
            value={core.locations.at}
            onChange={(at) => dispatch({ type: "location", at })}
            options={[{ value: "home", label: "Home" }, { value: "gym", label: "Gym" }]}
          />
        </div>
      ) : null}

      {plan.deload ? (
        <div className="banner info">
          <b>Deload week</b>
          {plan.deloadReason === "scheduled"
            ? "You've trained hard for a couple of months. This week is lighter so your body catches up, and you come back stronger."
            : "Recent sessions were grinders. This week is lighter so you come back stronger."}
        </div>
      ) : null}
      {away !== null ? (
        <div className="banner good">
          <b>Welcome back</b>
          {plan.easeBack ? `It's been ${plural(Math.floor(away / 7), "week")}. ${easeBackText(plan.easeBack)} ` : plan.comeback ? "It's been a couple of weeks, so today eases you back in. " : `It's been ${away} days. `}
          {plan.cardio?.easeBack ? "Today is steady cardio at an easy effort, with nothing hard in it. " : ""}
          Coming back after a break is the habit that matters most{returnBadge ? `, and finishing today earns the ${returnBadge} badge` : ""}.
        </div>
      ) : plan.cardio?.easeBack ? (
        <div className="banner info">
          <b>Easing back into cardio</b>
          It's been a couple of weeks or more since your last cardio, so today is steady at an easy effort, with nothing hard in it.
        </div>
      ) : null}
      {plan.kind === "cardio" && (plan.cardio?.options?.length ?? 0) > 1 ? (
        <div className="field">
          <span className="label">Activity</span>
          <div className="row-wrap" role="group" aria-label="Activity">
            {plan.cardio!.options!.map((a) => (
              <button key={a} type="button" className="chip" aria-pressed={plan.cardio!.activity === a} onClick={() => dispatch({ type: "settings", settings: { cardioActivity: a } })}>
                {ACTIVITY_NAME[a]}
              </button>
            ))}
          </div>
          <span className="meta small">Same plan and effort on any of them. Your pick is remembered for next time.</span>
        </div>
      ) : null}

      {gate}
      {!gate && plan.kind === "cardio" && healthPending(core) ? (
        <div className="banner info">
          <b>Steady for now</b>
          Harder minutes wait until you've answered three health questions.
          <div className="row-wrap" style={{ marginTop: 10 }}>
            <button type="button" className="btn small" onClick={() => dispatch({ type: "healthAgain" })}>Answer them</button>
          </div>
        </div>
      ) : null}

      {!gate && plan.kind === "strength" ? <SoreCheckCard core={core} history={history} plan={plan} now={now} /> : null}

      {plan.kind === "cardio" && plan.cardio ? (
        <section className="card stack" aria-label="Effort">
          <span className="eyebrow">Effort by interval</span>
          <EffortRuler segments={plan.cardio.segments} />
        </section>
      ) : null}

      <Section
        title={plan.kind === "strength" ? "The lineup" : `${plan.cardio?.totalMinutes ?? plan.budgetMinutes}-minute plan`}
        action={
          plan.kind === "strength" ? (
            <button
              type="button"
              className="link"
              onClick={() => {
                const now = Date.now();
                if (regenerateToday(core, history, now, minutes)) {
                  setNoOther(false);
                  dispatch({ type: "regenerate", now, minutes });
                } else setNoOther(true);
              }}
            >
              <Icon name="refresh" size={18} />
              Regenerate
            </button>
          ) : undefined
        }
      >
        {noOther ? <p className="meta small" role="status">Nothing else fits your equipment for today's session, so it stays as it is.</p> : null}
        {plan.kind === "strength" && isRegenerated(core) ? (
          <p className="meta small" role="status">
            New exercises, same muscles.{" "}
            <button type="button" className="link-btn" onClick={() => { setNoOther(false); dispatch({ type: "originalToday" }); }}>Back to the original</button>
          </p>
        ) : null}
        <div className="card list">
          {plan.kind === "strength" ? <Lineup plan={plan} units={loadUnitsFor(core.profile, core.equipment)} tips /> : <CardioLineup plan={plan} />}
        </div>
        {gate ? null : skipAsk ? (
          <div className="banner adjust">
            <b>Skip this session?</b>
            It's marked as skipped and the next one comes up. Your weights don't change.
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn" onClick={() => setSkipAsk(false)}>Keep it</button>
              <button type="button" className="btn danger" onClick={() => { setSkipAsk(false); dispatch({ type: "skip", now: Date.now() }); }}>Skip it</button>
            </div>
          </div>
        ) : (
          <button type="button" className="link" style={{ alignSelf: "center" }} onClick={() => setSkipAsk(true)}>
            <Icon name="next" size={18} />
            Skip this one
          </button>
        )}
      </Section>

      {remindInstall ? (
        <div className="banner adjust">
          <b>Add RepCurve to your Home Screen</b>
          In a Safari tab, your training can be cleared after a week without a visit. Installed, it stays. Tap Share, then Add to Home Screen (Settings shows how).
        </div>
      ) : null}
      {remindBackup ? (
        <div className="banner adjust">
          <b>{remindBackup === "first" ? "Keep your progress safe" : "Time for a backup"}</b>
          {remindBackup === "first"
            ? "Your training is saved only on this phone. A backup takes one tap: save it to Files or iCloud Drive, and you can restore it on any device."
            : "Your training is saved only on this device, and there's been a lot of it since the last backup."}
          <div className="row-wrap" style={{ marginTop: 10 }}>
            <BackupButton />
          </div>
        </div>
      ) : null}
      {plan.coverage?.map((n) => (
        <div key={n} className="banner adjust"><b>Missing a movement</b>{n}</div>
      ))}
      {plan.notes?.map((n) => (
        <div key={n} className="banner info"><b>{n.includes("on purpose") ? "Shorter on purpose" : "Short on room"}</b>{n}</div>
      ))}
      {benchmarks ? (
        <div className="banner info"><b>Benchmark session</b>One or more exercises start with a test set: as many good reps as you can, stopping with about two left. It sets your working weight for next time.</div>
      ) : null}

      <Section title="This week" tipRef={weekTip} action={streak > 1 ? <span className="streak num">{streak}-week streak</span> : undefined}>
        <div className="card stack" style={{ gap: 14 }}>
          <WeekStrip slots={slots} />
          {history.some((r) => !r.skipped) ? <ChallengeCard challenge={monthChallenge(history, core, now)} compact /> : null}
        </div>
      </Section>

      {history.some((r) => !r.skipped) ? <ReminderPrompt core={core} /> : null}
      {gate ? null : <MobilityToday
        core={core}
        history={history}
        workout={{ name: plan.name, minutes: plan.kind === "strength" ? plan.estimatedMinutes : (plan.cardio?.totalMinutes ?? plan.budgetMinutes) }}
        trainedToday={last !== undefined && new Date(last.finishedAt).toDateString() === new Date(now).toDateString()}
        fit={mobilityFit ? { ...mobilityFit, apply: () => setTime(mobilityFit.minutes) } : null}
      />}

      {last ? (
        <section className="card">
          <p className="eyebrow">Last time · {dayLabel(last.finishedAt, now)}</p>
          <p className="h3" style={{ marginTop: 6 }}>{last.name}</p>
          <p className="meta num">
            {last.activeMinutes} min{last.kind === "strength" ? ` · ${last.sets.length} sets` : last.cardio ? ` · effort ${last.cardio.effort}/10` : ""}
          </p>
        </section>
      ) : null}
    </div>
  );
}

/** Today's length only: the lengths that change the session, with what each one gives. */
function TimeSheet(props: { core: Core; history: SessionRecord[]; now: number; choices: number[]; chosen: number; usual: number; onPick: (m: number) => void; onClose: () => void }): React.ReactElement {
  const { core, history, now, choices, usual } = props;
  // The usual length can sit between two that change anything: it plays as the one below it.
  const options = choices.includes(props.chosen) ? choices : [...choices, props.chosen].sort((a, b) => a - b);
  const [pick, setPick] = useState(props.chosen);
  const plan = useMemo(() => todayPlan(core, history, now, pick === usual ? null : pick), [core, history, now, pick, usual]);
  return (
    <Sheet title="Today's time" onClose={props.onClose}>
      <div className="tip-row">
        <Art name="stopwatch" />
        <div className="stack" style={{ gap: 4 }}>
          <h3 className="h3">Today only</h3>
          <p className="meta">Pick the minutes you have. Your usual {usual} minutes stay as they are.</p>
        </div>
      </div>
      <ChipGrid label="Time" cols={5} value={pick} options={options.map((m) => ({ value: m, label: String(m) }))} onChange={setPick} />
      <div className="banner info" role="status">
        <b>{pick === usual ? "Your usual length" : pick < usual ? "A shorter session" : "A longer session"}</b>
        {plan.kind === "strength" ? `About ${Math.round(plan.estimatedMinutes)} minutes for ${plural(exerciseCount(plan), "exercise")}.` : `${plan.cardio?.totalMinutes ?? plan.budgetMinutes} minutes of ${cardioLabel(plan.cardio).toLowerCase()}.`}
        {pick === options[options.length - 1] && pick < 60 ? " That's everything today's session can add." : ""}
      </div>
      <div className="dock">
        <button type="button" className="btn primary" onClick={() => { props.onPick(pick); props.onClose(); }}>
          Update workout
          <Icon name="check" size={19} />
        </button>
      </div>
    </Sheet>
  );
}
