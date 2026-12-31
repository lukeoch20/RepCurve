import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { alternativesFor, areaName, cautionAreasFor, needsRampSet, prescriptionsOf, swapSticks, type Prescription, type SwapReason } from "@repcurve/engine";
import { getExercise } from "@repcurve/exercises";
import { loadUnitsFor, platesFor, plateText } from "@repcurve/shared";
import type { Feel, Rir } from "@repcurve/shared";
import { extraFor, hash, latestSet, varyOpener } from "../model/afterSet";
import { cheerFor, exerciseDone, type Cheer } from "../model/cheer";
import { RESERVE_OPTIONS, clock, easeBackText, loadNumber, loadText, plural, reserveLabel, setReserveLabel } from "../model/format";
import { contextFor } from "../model/plan";
import { profileFor } from "../model/profile";
import {
  MAX_ADDED_SETS,
  addedSets,
  elapsedMs,
  isSkippedSet,
  lastSetAt,
  loggedSet,
  looksLeftOpen,
  nextUp,
  prefill,
  progressSummary,
  setCount,
  setsForSlot,
  timerRemainingMs,
  type SetRef,
} from "../model/session";
import { REST_CHOICES, type ActiveSession, type Core } from "../model/types";
import { insteadText, lighterAfterPain, whyThisLoad } from "../model/why";
import { beep, keepAwake, unlockAudio } from "../platform/device";
import { haptic } from "../platform/haptics";
import { patsOn } from "../platform/pats";
import { useNow, useStore } from "../store/useAppStore";
import { ChipGrid, Hero, Icon, Section, Seg, Sheet, Toggle, TopBar } from "./common";
import { ExerciseInfo, TIER_LABEL } from "./ExerciseInfo";
import { PoseBadge } from "./StartPose";
import { PatOnTheBack } from "./PatOnTheBack";
import { Hint, useHint } from "./hints";
import { SHIELD_AUTO_MS, shieldTaps, useTapGuard } from "./tapShield";

interface SetValues {
  loadKg: number | null;
  reps: number;
  rir: Rir;
  feel: Feel | null;
  painFlag?: boolean;
}

/** What both views of an exercise share. */
interface Shared {
  core: Core;
  active: ActiveSession;
  up: SetRef | null;
  checked: ReadonlySet<string>;
  onChecked: (slot: string) => void;
  onPain: (slot: string, setIndex: number) => void;
  /** A new set was logged without pain: ask what it had left. */
  onLogged: (slot: string, setIndex: number) => void;
  /** The first set's hint is still to show. */
  hint: boolean;
}

export function SessionRunner(props: { core: Core; active: ActiveSession }): React.ReactElement {
  const { core, active } = props;
  const { dispatch, data } = useStore();
  const now = useNow(true, 250);
  const up = nextUp(active);
  const { done, total } = progressSummary(active);
  const [endOpen, setEndOpen] = useState(false);
  // The set being done, or every set of the session.
  const [all, setAll] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  // The set just flagged as painful: asked about after its exercise has left the screen.
  const [pain, setPain] = useState<{ slot: string; setIndex: number } | null>(null);
  // The set just logged, while its reps in reserve are asked for. It's saved already, and the rest timer runs.
  const [asking, setAsking] = useState<{ slot: string; setIndex: number } | null>(null);
  // Exercises whose "how does it feel today?" was answered with "fine".
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  // A set part way through being filled in, kept while its screen is away.
  const drafts = useRef(new Map<string, SetValues>());
  // A workout left open for hours asks once whether it ended back at the last set.
  const [leftOpenAnswered, setLeftOpenAnswered] = useState(false);
  const leftOpen = !leftOpenAnswered && looksLeftOpen(active, now);
  const paused = active.pausedAt !== null;
  // Kept here so looking at All sets and back is the same visit. Logging the first set ends it for good.
  const setHint = useHint("run.set");
  const anyLogged = active.sets.length > 0;
  useEffect(() => {
    if (anyLogged) setHint.done();
  }, [anyLogged, setHint.done]);

  useEffect(() => {
    if (!core.settings.keepAwake) return;
    keepAwake(true);
    return () => keepAwake(false);
  }, [core.settings.keepAwake]);

  // A pat on the back when an exercise's last planned set is logged. Exercises already done when
  // the runner opens (a reload mid-session) aren't cheered again, and each is cheered once.
  const [cheer, setCheer] = useState<Cheer | null>(null);
  const cheered = useRef<Set<string> | null>(null);
  // Before the screen is drawn, so the rest pop-up doesn't flash up ahead of the pat.
  useLayoutEffect(() => {
    // The answer can change what there is to cheer about, so it comes first.
    if (asking) return;
    const done = prescriptionsOf(active.plan).filter((p) => exerciseDone(active, p)).map((p) => p.slot);
    if (cheered.current === null) {
      cheered.current = new Set(done);
      return;
    }
    const fresh = done.filter((slot) => !cheered.current!.has(slot));
    fresh.forEach((slot) => cheered.current!.add(slot));
    // Only the exercise whose set was just logged, and only when pats are on for this device.
    const latest = active.sets.length > 0 ? active.sets.reduce((a, b) => (b.at > a.at ? b : a)) : null;
    const slot = latest && fresh.includes(latest.slot ?? "") ? latest.slot! : null;
    if (!slot || !patsOn()) return;
    const c = cheerFor(active, slot, data.history, loadUnitsFor(core.profile, core.equipment));
    if (c) setCheer(c);
  }, [active, asking, data.history, core.profile, core.equipment]);

  // The rest pop-up: up while a rest or switch counts down, once the set's question and any pat are out
  // of the way, and gone by itself at zero. Hidden, the countdown carries on in a card on the screen.
  // Hiding it lasts until another set is logged.
  const [hidden, setHidden] = useState(false);
  const logged = active.sets.length;
  const wasLogged = useRef(logged);
  useLayoutEffect(() => {
    if (logged > wasLogged.current) setHidden(false);
    wasLogged.current = logged;
  }, [logged]);
  const counting = active.timer !== null && timerRemainingMs(active.timer, now, active.pausedAt) > 0;
  const restOpen = counting && up !== null && !paused && !hidden && !asking && !cheer && !pain && !leftOpen && !endOpen;
  useTapGuard();
  const wasRestOpen = useRef(restOpen);
  useLayoutEffect(() => {
    if (wasRestOpen.current && !restOpen && active.timer && !counting) shieldTaps(SHIELD_AUTO_MS);
    wasRestOpen.current = restOpen;
  }, [restOpen, counting, active.timer]);
  // The rest or switch length being picked. Kept here so it outlives the pop-up when the time runs out.
  const [lengthOpen, setLengthOpen] = useState(false);
  // What the pop-up has said about the last set, once there was time to read it, isn't said again on the
  // screen behind it, unless the pop-up was hidden.
  const [told, setTold] = useState<string | null>(null);
  const last = latestSet(active);
  const note = `${last?.at} ${last?.slot ? active.advice[last.slot]?.message : ""}`;

  // Any tap in the runner or its pop-ups (re)enables sound, e.g. after the app was reloaded mid-session.
  useEffect(() => {
    document.addEventListener("pointerdown", unlockAudio);
    return () => document.removeEventListener("pointerdown", unlockAudio);
  }, []);

  // Finishing with sets still to do always asks first, so a stray tap can't end the workout.
  const finish = () => {
    if (active.sets.length === 0 || up) {
      setEndOpen(true);
      return;
    }
    if (core.settings.haptics) haptic("session");
    dispatch({ type: "finish", now: Date.now() });
  };

  // Each new set, and each change of view, starts at the top.
  const place = all ? "all" : up ? `${up.slot} ${up.setIndex}` : "done";
  const placed = useRef(place);
  useEffect(() => {
    if (placed.current === place) return;
    placed.current = place;
    window.scrollTo(0, 0);
  }, [place]);

  const shared: Shared = {
    core,
    active,
    up,
    checked,
    onChecked: (slot) => setChecked((c) => new Set(c).add(slot)),
    onPain: (slot, setIndex) => setPain({ slot, setIndex }),
    onLogged: (slot, setIndex) => setAsking({ slot, setIndex }),
    hint: setHint.open && !anyLogged && !active.timer,
  };
  const planned = up ? prescriptionsOf(active.plan).find((p) => p.slot === up.slot) : undefined;
  const timer = active.timer && !restOpen ? <TimerCard active={active} now={now} onLength={() => setLengthOpen(true)} /> : null;
  const showNotes = all || active.sets.length === 0;
  const notes = showNotes ? (
    <>
      {active.plan.deload ? (
        <div className="banner info">
          <b>Deload week</b>
          {active.plan.deloadReason === "scheduled" ? "A planned light week after a long run of training" : "Your last few sessions were grinders"}, so this week is
          lighter: one round fewer and a dumbbell down. Progress resumes next week.
        </div>
      ) : null}
      {active.plan.comeback ? (
        <div className="banner info">
          <b>{active.plan.easeBack && !active.plan.easeBack.first ? "Easing back in" : "Welcome back"}</b>
          {active.plan.easeBack
            ? easeBackText(active.plan.easeBack)
            : "It's been a while, so today is a little lighter. Next session picks up from what you lift today."}
        </div>
      ) : null}
    </>
  ) : null;

  return (
    <>
      {active.timer ? <TimerEnd core={core} active={active} now={now} /> : null}
      <main className="app has-dock stack-lg">
        {all ? (
          <>
            <TopBar label="Workout" backLabel="Back to current set" onBack={() => setAll(false)} />
            <header className="stack">
              <p className="eyebrow accent">{active.plan.name}</p>
              <h1 className="title">All sets</h1>
              <p className="meta">Tap a set to log it or change it.</p>
            </header>
            {timer}
            {notes}
            <Warmup active={active} />
            {active.plan.supersets.map((ss, g) => (
              <section key={ss.label} className="stack" aria-label={`Superset ${ss.label}`}>
                <div className="superset-label">
                  <span className="eyebrow">Superset {ss.label}</span>
                  <span className="meta small num">
                    {plural(ss.rounds, "round")} · alternate {ss.items.map((_, i) => `${ss.label}${i + 1}`).join(" and ")}
                    {ss.items.some((p) => p.sets < ss.rounds)
                      ? ` · ${ss.items.map((p, i) => (p.sets < ss.rounds ? `${ss.label}${i + 1}` : null)).filter(Boolean).join(" and ")} sits out the last round`
                      : ""}
                  </span>
                </div>
                {ss.items.map((p, i) => (
                  <ExerciseBlock key={p.slot} {...shared} p={p} tag={`${ss.label}${i + 1}`} group={g} position={i} />
                ))}
              </section>
            ))}
            {active.plan.finisher ? (
              <section className="stack" aria-label="Core finisher">
                <div className="superset-label">
                  <span className="eyebrow">Core finisher</span>
                </div>
                <ExerciseBlock {...shared} p={active.plan.finisher} tag={finisherTag(active)} group={-1} position={0} />
              </section>
            ) : null}
            <div className="dock">
              <button type="button" className="btn primary" onClick={() => setAll(false)}>
                {up ? "Back to current set" : "Back"}
                <Icon name="arrowRight" size={19} />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="runner-head">
              <div className="runner-row">
                <div className="row">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={paused ? "Resume" : "Pause"}
                    onClick={() => {
                      dispatch({ type: paused ? "resume" : "pause", now: Date.now() });
                      if (!paused) setPauseOpen(true);
                    }}
                  >
                    <Icon name={paused ? "play" : "pause"} size={19} />
                  </button>
                  <div className="runner-clock" aria-label="Elapsed time">{clock(elapsedMs(active, now))}</div>
                </div>
                <p className="eyebrow">{active.plan.name}</p>
                <button type="button" className="link" onClick={() => setEndOpen(true)}>
                  End
                  <Icon name="close" size={16} />
                </button>
              </div>
              <div className="spread meta small num" style={{ marginTop: 8 }}>
                <span>Sets logged</span>
                <span className="sets-done">{done} of {total} sets</span>
              </div>
              <div className="progress-track" aria-hidden="true">
                <div className="progress-fill" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
              </div>
            </div>
            {paused ? (
              <div className="banner info">
                <b>Paused</b>
                Take the time you need. The clock and rest timer wait for you.
              </div>
            ) : null}
            {timer}
            {!restOpen && (hidden || told !== note) ? <AfterSet core={core} active={active} up={up} waiting={asking !== null} /> : null}
            {notes}
            {active.sets.length === 0 ? <Warmup active={active} /> : null}
            {up && planned ? (
              <CurrentSet key={planned.slot} {...shared} up={up} p={planned} drafts={drafts.current} onAll={() => setAll(true)} />
            ) : (
              <>
                <Hero heading={1} eyebrow={active.plan.name} title="That's every set">
                  <p className="meta num">{plural(active.sets.length, "set")} logged</p>
                </Hero>
                <button type="button" className="link" style={{ alignSelf: "center" }} onClick={() => setAll(true)}>
                  <Icon name="list" size={19} />
                  All sets
                </button>
                <div className="dock">
                  <button type="button" className="btn primary" onClick={finish}>
                    Finish session
                    <Icon name="check" size={19} />
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </main>

      {leftOpen ? <LeftOpenSheet core={core} active={active} now={now} onKeepGoing={() => setLeftOpenAnswered(true)} /> : null}

      {pain ? <PainSheet active={active} slot={pain.slot} setIndex={pain.setIndex} onClose={() => setPain(null)} /> : null}

      {asking && !leftOpen ? <ReserveSheet core={core} active={active} slot={asking.slot} setIndex={asking.setIndex} onClose={() => setAsking(null)} /> : null}

      {restOpen ? (
        <RestSheet
          core={core}
          active={active}
          up={up}
          now={now}
          draft={drafts.current.get(draftKey(up))}
          note={note}
          onRead={setTold}
          onLength={() => setLengthOpen(true)}
          onHide={() => setHidden(true)}
          onContinue={() => {
            setAll(false);
            dispatch({ type: "timerClear" });
          }}
        />
      ) : null}
      {lengthOpen && active.timer ? <LengthSheet t={active.timer} onClose={() => setLengthOpen(false)} /> : null}

      {cheer && !leftOpen && !endOpen && !pain && !asking ? (
        <PatOnTheBack
          cheer={cheer}
          onClose={() => setCheer(null)}
          onFinish={() => {
            setCheer(null);
            finish();
          }}
        />
      ) : null}

      {paused && pauseOpen && !endOpen && !leftOpen ? (
        <Sheet title="Workout paused" onClose={() => setPauseOpen(false)}>
          <Hero eyebrow="Time so far" title={<span className="num">{clock(elapsedMs(active, now))}</span>} art="stopwatch">
            <p className="meta num">{plural(active.sets.length, "set")} saved</p>
          </Hero>
          <button type="button" className="btn danger big" onClick={() => { setPauseOpen(false); setEndOpen(true); }}>
            End session
          </button>
          <div className="dock">
            <button type="button" className="btn primary" onClick={() => { setPauseOpen(false); dispatch({ type: "resume", now: Date.now() }); }}>
              Resume workout
              <Icon name="play" size={19} />
            </button>
          </div>
        </Sheet>
      ) : null}

      {endOpen && !leftOpen ? (
        <Sheet title="End this session?" onClose={() => setEndOpen(false)}>
          {active.sets.length > 0 ? (
            <>
              <p className="prose meta">
                {plural(active.sets.length, "set")} logged. Tap 'Finish and save' to keep {active.sets.length === 1 ? "it" : "them"}.
                {up ? " Remaining sets will count as skipped." : ""}
              </p>
              <button
                type="button"
                className="btn primary big"
                onClick={() => {
                  if (core.settings.haptics) haptic("session");
                  dispatch({ type: "finish", now: Date.now() });
                }}
              >
                Finish and save
                <Icon name="check" size={19} />
              </button>
            </>
          ) : (
            <p className="prose meta">Nothing is logged yet. You can come back to it later, or set it aside and start fresh.</p>
          )}
          <button type="button" className="btn big" onClick={() => setEndOpen(false)}>
            Keep going
          </button>
          <button type="button" className="btn danger big" onClick={() => dispatch({ type: "discard" })}>
            Discard this session
          </button>
        </Sheet>
      ) : null}
    </>
  );
}

/** Where a part filled-in set is kept. */
const draftKey = (ref: Pick<SetRef, "slot" | "exerciseId" | "setIndex">): string => `${ref.slot} ${ref.exerciseId} ${ref.setIndex}`;

/** How long the rest pop-up has to be up for its note to count as read, ms. */
const READ_MS = 2000;

const finisherTag = (active: ActiveSession): string => String.fromCharCode(65 + active.plan.supersets.length);

/** An exercise's short name in the session (A1, B2), then its title and how many of its sets are left. */
function sessionItems(active: ActiveSession): { p: Prescription; tag: string; group: number }[] {
  return [
    ...active.plan.supersets.flatMap((ss, group) => ss.items.map((p, i) => ({ p, tag: `${ss.label}${i + 1}`, group }))),
    ...(active.plan.finisher ? [{ p: active.plan.finisher, tag: finisherTag(active), group: -1 }] : []),
  ];
}

/** "Did you finish this workout around 7:42 PM?": save it as ending at the last set, or carry on. */
function LeftOpenSheet(props: { core: Core; active: ActiveSession; now: number; onKeepGoing: () => void }): React.ReactElement {
  const { dispatch } = useStore();
  const last = lastSetAt(props.active)!;
  const at = new Date(last);
  const sameDay = at.toDateString() === new Date(props.now).toDateString();
  const time = at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const when = sameDay ? time : `${at.toLocaleDateString(undefined, { weekday: "long" })} at ${time}`;
  return (
    <Sheet title="Still going?" onClose={props.onKeepGoing}>
      <p className="prose meta">Did you finish this workout around {when}? Your last set was logged then.</p>
      <button
        type="button"
        className="btn primary big"
        onClick={() => {
          if (props.core.settings.haptics) haptic("session");
          dispatch({ type: "finish", now: Date.now(), at: last });
        }}
      >
        Yes, finish it as of {time}
      </button>
      <button type="button" className="btn big" onClick={props.onKeepGoing}>
        No, keep going
      </button>
    </Sheet>
  );
}

function Warmup(props: { active: ActiveSession }): React.ReactElement | null {
  const { data, dispatch } = useStore();
  const items = props.active.plan.warmup;
  const [open, setOpen] = useState(props.active.sets.length === 0);
  if (items.length === 0) return null;
  const doneCount = items.filter((w) => props.active.warmupDone.includes(w.name)).length;
  // A light tap for each step, and a stronger double one for the last. Unticking is silent.
  const toggle = (name: string, on: boolean) => {
    if (!on && data.core?.settings.haptics) haptic(doneCount + 1 === items.length ? "checkAll" : "check");
    dispatch({ type: "warmup", name });
  };
  return (
    <section className="block">
      <button type="button" className="line" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="tile-icon"><Icon name="run" /></span>
        <span className="grow">
          <span className="name">Warm-up</span>
          <span className="sub">{props.active.plan.warmupMinutes} min · {doneCount} of {items.length} done</span>
        </span>
        <span style={{ display: "inline-flex", transform: open ? "rotate(90deg)" : undefined, color: "var(--muted)" }}>
          <Icon name="chevronRight" size={18} />
        </span>
      </button>
      {open
        ? items.map((w) => {
            const on = props.active.warmupDone.includes(w.name);
            return (
              <div key={w.name} className={`set warm${on ? " done" : ""}`}>
                <button type="button" className="set-row wide" onClick={() => toggle(w.name, on)} aria-pressed={on}>
                  <span className="grow">
                    <b>{w.name}</b>
                    <span className="meta small" style={{ display: "block" }}>{w.prescription}</span>
                  </span>
                  {/* Always there, so the check can draw itself in when it's tapped (styles.css). */}
                  <span className="tick" aria-hidden="true"><Icon name="check" size={16} strokeWidth={2.6} drawn /></span>
                </button>
              </div>
            );
          })
        : null}
    </section>
  );
}

/** An exercise that hurt lately, still to be asked about before its first set today. */
const needsCheck = ({ active, p, checked }: Pick<Shared, "active" | "checked"> & { p: Prescription }): boolean =>
  p.painCheck === true && !checked.has(p.slot) && setsForSlot(active, p.slot).length === 0 && !active.skippedSlots.includes(p.slot);

/** What to know before an exercise's next set: pain last time, a test set, and advice from the last one. */
function Notices(props: Shared & { p: Prescription; group: number; onGentler: () => void }): React.ReactElement {
  const { active, p } = props;
  const { dispatch, data } = useStore();
  const fresh = setsForSlot(active, p.slot).length === 0 && !active.skippedSlots.includes(p.slot);
  const advice = active.advice[p.slot];
  return (
    <>
      {needsCheck(props) ? (
        <div className="banner adjust" role="status">
          <b>{p.caution ? `Your ${areaName(p.caution)} hurt recently` : "Last time this hurt"}</b>
          {p.caution
            ? `This one works your ${areaName(p.caution)} too. How does it feel today? Go ahead only if it's fine at rest and moving it gently without weight doesn't hurt. It's held steady until your ${areaName(p.caution)} has had a couple of pain-free sessions.`
            : "How does it feel today? Go ahead only if it's fine at rest and moving it gently without weight doesn't hurt."}
          {!p.caution && lighterAfterPain(p, data.history) ? " The weight is lighter today." : ""}
          <div className="row-wrap" style={{ marginTop: 10 }}>
            <button type="button" className="btn small" onClick={() => props.onChecked(p.slot)}>Feels fine</button>
            <button type="button" className="btn small" onClick={props.onGentler}>Something gentler</button>
            <button type="button" className="btn small" onClick={() => dispatch({ type: "skipSlot", slot: p.slot })}>Skip it today</button>
          </div>
        </div>
      ) : null}
      {p.benchmarkSet && fresh ? (
        <div className="banner info bench">
          <b>Benchmark set</b>
          First set: as many clean reps as you can, stopping when you could still do about two more (max 20). It sets your working weight for next time.
        </div>
      ) : null}
      {advice?.message ? (
        <div className={`suggestion${advice.tone === "good" ? "" : advice.tone === "stop" ? " stop" : " adjust"}`} role="status">
          <span className="icon"><Icon name={advice.tone === "good" ? "trendUp" : "alert"} size={20} /></span>
          <span>
            <b>{advice.tone === "good" ? "Suggestion" : advice.tone === "stop" ? "Stop here" : "Adjust"}</b>
            <span style={{ display: "block" }}>{adviceText(active, p.slot, advice.message)}</span>
          </span>
        </div>
      ) : null}
    </>
  );
}

/** The coach's note, with its "Good set." or "Logged." put a different way from set to set. */
const adviceText = (active: ActiveSession, slot: string, message: string): string =>
  varyOpener(message, hash(`${active.id}|${slot}|${setsForSlot(active, slot).length}`));

/**
 * Something extra about the set just logged, on about one set in four. An exercise's last set says
 * it in the pat on the back instead, and turning pats off turns this off too. The coach's note about
 * the set shares its card, so the next set isn't pushed further down the screen. It waits while reps in reserve are being asked for: the
 * answer can change the coaching.
 */
function AfterSet(props: { core: Core; active: ActiveSession; up: SetRef | null; waiting: boolean }): React.ReactElement | null {
  const { core, active, up, waiting } = props;
  const { data } = useStore();
  const units = loadUnitsFor(core.profile, core.equipment);
  const extra = useMemo(() => {
    const last = latestSet(active);
    const p = prescriptionsOf(active.plan).find((x) => x.slot === last?.slot);
    // Coaching to ease off or stop has the floor to itself.
    if (waiting || !last || !p || !patsOn() || active.advice[p.slot]?.tone !== "good") return null;
    // The pat on the back has this one. A set added after that doesn't get a pat, so it's said here.
    if (exerciseDone(active, p) && !last.extra) return null;
    return extraFor(active, data.history, units);
  }, [active, data.history, units, waiting]);
  const note = lastAdvice(active, up);
  if (!extra) return <LastAdvice active={active} up={up} />;
  return (
    <div className="suggestion after-set" role="status">
      <span className="icon"><Icon name="cup" size={20} /></span>
      <span>
        <b>{extra.title}</b>
        <span style={{ display: "block" }}>{extra.text}</span>
        {note ? <span className="meta small" style={{ display: "block", marginTop: 4 }}>{note.name}: {note.message}</span> : null}
      </span>
    </div>
  );
}

/** The coach's note on the set just logged, when the screen has already moved on to another exercise. */
function lastAdvice(active: ActiveSession, up: SetRef | null): { name: string; message: string; tone: string } | null {
  const last = latestSet(active);
  const advice = last?.slot && last.slot !== up?.slot ? active.advice[last.slot] : undefined;
  const p = prescriptionsOf(active.plan).find((x) => x.slot === last?.slot);
  return advice?.message && p ? { name: p.name, message: adviceText(active, p.slot, advice.message), tone: advice.tone } : null;
}

/** What the set just logged means, when the screen has already moved on to another exercise. */
function LastAdvice(props: { active: ActiveSession; up: SetRef | null }): React.ReactElement | null {
  const advice = lastAdvice(props.active, props.up);
  if (!advice) return null;
  return (
    <div className={`suggestion${advice.tone === "good" ? "" : advice.tone === "stop" ? " stop" : " adjust"}`} role="status">
      <span className="icon"><Icon name={advice.tone === "good" ? "trendUp" : "alert"} size={20} /></span>
      <span>
        <b>{advice.name}</b>
        <span style={{ display: "block" }}>{advice.message}</span>
      </span>
    </div>
  );
}

/** Why the exercise has its weight or target, and what to know about it, behind one tap. */
function Why(props: { core: Core; active: ActiveSession; p: Prescription }): React.ReactElement {
  const { data } = useStore();
  const [open, setOpen] = useState(false);
  const { p } = props;
  const id = `why-${p.slot}`;
  return (
    <div className="why">
      <button type="button" className="why-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {p.loadKg !== null ? "Why this weight?" : "Why this target?"}
      </button>
      {open ? (
        <div className="why-panel" id={id}>
          {whyThisLoad(p, props.active, data.history, loadUnitsFor(props.core.profile, props.core.equipment)).map((line) => (
            <p key={line} style={{ margin: 0 }}>{line}</p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function targetOf(active: ActiveSession, p: Prescription): string {
  const added = addedSets(active, p.slot);
  return `${plural(p.sets, "set")}${added > 0 ? ` + ${added} added` : ""} · ${p.targetReps}${p.loadType === "time" ? " s" : " reps"}${p.unilateral ? " per side" : ""} · range ${p.repRange[0]}–${p.repRange[1]}${p.loadKg !== null ? ` · ${p.loadDisplay}` : ""}`;
}

const RAMP = "Warm up first: one easy set of 5 at about half your working weight.";

/** The set to do now, on its own: what it is, what to record, and what comes after it. */
function CurrentSet(props: Shared & { up: SetRef; p: Prescription; drafts: Map<string, SetValues>; onAll: () => void }): React.ReactElement {
  const { core, active, up, p, drafts } = props;
  const { dispatch } = useStore();
  const [infoOpen, setInfoOpen] = useState(false);
  const [swap, setSwap] = useState<"swap" | "gentler" | null>(null);
  const logged = setsForSlot(active, p.slot).length;
  const items = sessionItems(active);
  const tag = items.find((x) => x.p.slot === p.slot)?.tag ?? up.label;
  const key = draftKey({ slot: p.slot, exerciseId: p.exerciseId, setIndex: up.setIndex });
  const left = (x: Prescription) =>
    Array.from({ length: setCount(active, x.slot) }, (_, i) => i).filter((i) => !loggedSet(active, x.slot, i) && !isSkippedSet(active, x.slot, i) && !(x.slot === p.slot && i === up.setIndex)).length;
  // The rest of the pair first, then what follows; a skipped exercise isn't coming.
  const coming = items.filter((x) => !active.skippedSlots.includes(x.p.slot) && left(x.p) > 0).sort((a, b) => Number(a.p.slot === p.slot) - Number(b.p.slot === p.slot));
  return (
    <>
      <SetEditor
        // An answer about the last set can change this one's weight and reps.
        key={`${key} ${JSON.stringify(active.nextSet[p.slot] ?? null)}`}
        docked
        hint={props.hint && !needsCheck(props)}
        core={core}
        active={active}
        p={p}
        setIndex={up.setIndex}
        existing={false}
        draft={drafts.get(key)}
        onDraft={(v) => drafts.set(key, v)}
        onSave={(values) => {
          drafts.delete(key);
          if (values.painFlag) props.onPain(p.slot, up.setIndex);
          else props.onLogged(p.slot, up.setIndex);
          if (core.settings.haptics) haptic("set");
          dispatch({ type: "log", ref: up, values, now: Date.now() });
        }}
        head={
          <>
            <div className="now-top">
              <span className="eyebrow">{tag} / Set {up.setIndex + 1} of {setCount(active, p.slot)}</span>
              <button type="button" className="link" onClick={props.onAll}>
                <Icon name="list" size={19} />
                All sets
              </button>
            </div>
            <div className="spread">
              <h1 className="title">{p.name}</h1>
              <PoseBadge id={p.exerciseId} />
            </div>
            <div className="now-links">
              <button type="button" className="link" aria-haspopup="dialog" onClick={() => setInfoOpen(true)}>
                <Icon name="book" size={19} />
                How to
              </button>
              {logged === 0 ? (
                <button type="button" className="link" onClick={() => setSwap("swap")}>
                  <Icon name="swap" size={19} />
                  Swap
                </button>
              ) : null}
              <button type="button" className="link" onClick={() => dispatch({ type: "skipSlot", slot: p.slot })}>Skip exercise</button>
            </div>
            {up.setIndex === 0 && up.group > 0 && needsRampSet(p, up.group) ? <p className="meta small">{RAMP}</p> : null}
            {p.insteadOf ? <p className="meta small">{insteadText(p.insteadOf)}</p> : null}
            <Notices {...props} group={up.group} onGentler={() => setSwap("gentler")} />
          </>
        }
      >
        <div className="links">
          <button type="button" className="link" onClick={() => dispatch({ type: "skipSet", slot: p.slot, setIndex: up.setIndex })} aria-label={`Skip this set (set ${up.setIndex + 1})`}>
            <Icon name="next" size={19} />
            Skip this set
          </button>
          {addedSets(active, p.slot) < MAX_ADDED_SETS ? (
            <button type="button" className="link" aria-label={`Add a set of ${p.name}`} onClick={() => dispatch({ type: "addSet", slot: p.slot })}>
              <Icon name="plus" size={19} />
              Add a set
            </button>
          ) : null}
        </div>
        <Why core={core} active={active} p={p} />
        {coming.length > 0 ? (
          <Section title="Up next">
            <div className="card list lines">
              {coming.slice(0, 3).map((x) => (
                <div key={x.p.slot} className="line">
                  <span className="stamp" aria-hidden="true">{x.tag}</span>
                  <span className="name grow">{x.p.name}</span>
                  <span className="trail">{plural(left(x.p), "set")}</span>
                </div>
              ))}
            </div>
          </Section>
        ) : null}
      </SetEditor>
      {infoOpen ? <ExerciseInfo exerciseId={p.exerciseId} onClose={() => setInfoOpen(false)} /> : null}
      {swap ? <SwapSheet core={core} active={active} p={p} {...(swap === "gentler" ? { reason: "hard" as const, fromPain: true } : {})} onClose={() => setSwap(null)} /> : null}
    </>
  );
}

/** One exercise on the All sets page, with each of its sets to open, log or change. */
function ExerciseBlock(props: Shared & { p: Prescription; tag: string; group: number; position: number }): React.ReactElement {
  const { core, active, p, tag, group, position, up } = props;
  const { dispatch } = useStore();
  const [infoOpen, setInfoOpen] = useState(false);
  const [swap, setSwap] = useState<"swap" | "gentler" | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const skipped = active.skippedSlots.includes(p.slot);
  const logged = setsForSlot(active, p.slot);
  const units = loadUnitsFor(core.profile, core.equipment);
  const added = addedSets(active, p.slot);
  const count = setCount(active, p.slot);
  // The last added set can be taken back while it isn't logged.
  const removable = added > 0 && !loggedSet(active, p.slot, count - 1);
  const unit = p.loadType === "time" ? "s" : p.unilateral ? "reps a side" : "reps";
  const load = (loadKg: number | null) => (loadKg !== null ? `${loadNumber(loadKg, units)} ${units} × ` : p.loadType === "band" ? "Band × " : "");

  return (
    <article className={`block${skipped ? " skipped" : ""}`}>
      <div className="block-head">
        <span className="stamp" aria-hidden="true">{tag}</span>
        <div className="grow">
          <h2 className="block-name" style={{ margin: 0 }}>
            <button type="button" className="exercise-link" aria-haspopup="dialog" onClick={() => setInfoOpen(true)}>{p.name}</button>
          </h2>
          <div className="block-target">{targetOf(active, p)}</div>
          {p.loadType === "barbell" && p.loadKg !== null ? <div className="block-target">{plateText(platesFor(p.loadKg, getExercise(p.exerciseId).barKg, units), units)}</div> : null}
          {group > 0 && needsRampSet(p, group) ? <div className="block-target">{RAMP}</div> : null}
          {p.insteadOf ? <div className="block-target">{insteadText(p.insteadOf)}</div> : null}
        </div>
      </div>
      <Notices {...props} onGentler={() => setSwap("gentler")} />
      {Array.from({ length: count }, (_, setIndex) => {
        const done = loggedSet(active, p.slot, setIndex);
        const isUp = !!up && up.slot === p.slot && up.setIndex === setIndex;
        const open = !skipped && editing === setIndex;
        const ref: SetRef = { slot: p.slot, exerciseId: p.exerciseId, setIndex, group, round: setIndex, position, label: tag };
        const planned = done ? null : prefill(active, p.slot, setIndex);
        const benchmark = !done && p.benchmarkSet && setIndex === 0;
        const felt = done ? setReserveLabel(done, p.loadType) : "";
        const text = done
          ? `${load(done.loadKg)}${done.reps} ${unit}${felt && felt !== "–" && felt !== "—" ? ` · ${felt}` : ""}`
          : `${load(planned!.loadKg)}${benchmark ? "max" : planned!.reps} ${unit}`;
        // The spoken name starts with the row's visible text, in order (so voice control can
        // match what's on screen), then says what state the set is in.
        const label = `Set ${setIndex + 1}: ${text}, ${done ? (done.painFlag ? "done, pain" : "done") : benchmark ? "benchmark" : isUp ? "up next" : "to do"}`;
        if (!done && isSkippedSet(active, p.slot, setIndex)) {
          return (
            <div key={setIndex} className="set set-skipped">
              <button
                type="button"
                className="set-row wide"
                onClick={() => setEditing(open ? null : setIndex)}
                aria-expanded={open}
                aria-label={`Set ${setIndex + 1}: skipped`}
                disabled={skipped}
              >
                <span className="n">Set {setIndex + 1}</span>
                <span className="cell">Skipped</span>
                <span className="tick" aria-hidden="true">–</span>
              </button>
              {open ? (
                <div className="editor">
                  <p className="meta small" style={{ margin: 0 }}>
                    Skipped for today. It doesn't count against you: {p.name} stays where it is next time, rather than being judged on fewer sets.
                  </p>
                  <button
                    type="button"
                    className="btn"
                    style={{ alignSelf: "flex-start" }}
                    onClick={() => {
                      dispatch({ type: "unskipSet", slot: p.slot, setIndex });
                      setEditing(null);
                    }}
                  >
                    Undo skip
                  </button>
                </div>
              ) : null}
            </div>
          );
        }
        return (
          <div key={setIndex} className={`set${done ? (done.painFlag ? " pain" : " done") : ""}${isUp ? " current" : ""}`} data-current={isUp || undefined}>
            <button type="button" className="set-row" onClick={() => setEditing(open ? null : setIndex)} aria-expanded={open} aria-label={label} disabled={skipped}>
              {/* The space (not drawn) keeps the row's text readable as words. */}
              <span className="n">Set {setIndex + 1}</span>{" "}
              <span className="cell num">{text}</span>
              <span className="tick" aria-hidden="true">
                {done ? done.painFlag ? "!" : <Icon name="check" size={15} strokeWidth={2.8} /> : null}
              </span>
            </button>
            {open ? (
              <SetEditor
                key={`${setIndex}-${done?.at ?? "new"}`}
                core={core}
                active={active}
                p={p}
                setIndex={setIndex}
                existing={!!done}
                hint={props.hint && !needsCheck(props)}
                onSave={(values) => {
                  if (values.painFlag && !done?.painFlag) props.onPain(p.slot, setIndex);
                  if (done) dispatch({ type: "edit", slot: p.slot, setIndex, values });
                  else {
                    if (core.settings.haptics) haptic("set");
                    dispatch({ type: "log", ref, values, now: Date.now() });
                    if (!values.painFlag) props.onLogged(p.slot, setIndex);
                  }
                  setEditing(null);
                }}
                onDelete={() => {
                  dispatch({ type: "remove", slot: p.slot, setIndex });
                  setEditing(null);
                }}
              >
                {done ? null : (
                  <button
                    type="button"
                    className="link"
                    style={{ alignSelf: "flex-start" }}
                    onClick={() => {
                      dispatch({ type: "skipSet", slot: p.slot, setIndex });
                      setEditing(null);
                    }}
                    aria-label={`Skip this set (set ${setIndex + 1})`}
                  >
                    <Icon name="next" size={19} />
                    Skip this set
                  </button>
                )}
              </SetEditor>
            ) : null}
          </div>
        );
      })}
      <div className="menu">
        {!skipped && added < MAX_ADDED_SETS ? (
          <button type="button" className="link" aria-label={`Add a set of ${p.name}`} onClick={() => dispatch({ type: "addSet", slot: p.slot })}>
            <Icon name="plus" size={19} />
            Add a set
          </button>
        ) : null}
        {!skipped && removable ? (
          <button type="button" className="link" onClick={() => { if (editing === count - 1) setEditing(null); dispatch({ type: "removeAddedSet", slot: p.slot }); }}>
            Remove set {count}
          </button>
        ) : null}
        {logged.length === 0 && !skipped ? (
          <button type="button" className="link" onClick={() => setSwap("swap")}>
            <Icon name="swap" size={19} />
            Swap
          </button>
        ) : null}
        {skipped ? (
          <button type="button" className="link" onClick={() => dispatch({ type: "unskipSlot", slot: p.slot })}>
            Undo skip
          </button>
        ) : (
          <button type="button" className="link" onClick={() => dispatch({ type: "skipSlot", slot: p.slot })}>
            Skip exercise
          </button>
        )}
      </div>
      <Why core={core} active={active} p={p} />
      {infoOpen ? <ExerciseInfo exerciseId={p.exerciseId} onClose={() => setInfoOpen(false)} /> : null}
      {swap ? <SwapSheet core={core} active={active} p={p} {...(swap === "gentler" ? { reason: "hard" as const, fromPain: true } : {})} onClose={() => setSwap(null)} /> : null}
    </article>
  );
}

/** What a set records: weight and reps, and its reps in reserve once it's logged (see ReserveSheet). `docked` is the current set, whose buttons sit in the bar along the bottom. */
function SetEditor(props: {
  core: Core;
  active: ActiveSession;
  p: Prescription;
  setIndex: number;
  existing: boolean;
  hint: boolean;
  docked?: boolean;
  draft?: SetValues | undefined;
  onDraft?: (v: SetValues) => void;
  onSave: (v: SetValues) => void;
  onDelete?: () => void;
  head?: React.ReactNode;
  children?: React.ReactNode;
}): React.ReactElement {
  const { core, active, p, setIndex } = props;
  const initial = props.draft ?? prefill(active, p.slot, setIndex);
  const exercise = getExercise(p.exerciseId);
  const owned = contextFor(core).loadsFor(exercise);
  const [loadKg, setLoadKg] = useState<number | null>(initial.loadKg);
  const [reps, setReps] = useState(initial.reps);
  const [rir, setRir] = useState<Rir>(initial.rir);
  const [feel, setFeel] = useState<Feel | null>(initial.feel);
  const [pain, setPain] = useState(loggedSet(active, p.slot, setIndex)?.painFlag === true);
  const ref = useRef<HTMLDivElement>(null);
  const units = loadUnitsFor(core.profile, core.equipment);
  const isTime = p.loadType === "time";
  const step = isTime ? 5 : 1;
  // A light tick for each notch of a stepper or the effort scale (App Store app only).
  const tick = () => {
    touched.current = true;
    if (core.settings.haptics) haptic("tick");
  };

  useEffect(() => {
    if (!props.docked) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [props.docked]);

  // Kept once something is changed, so a look at the other sets doesn't lose it.
  const touched = useRef(false);
  const { onDraft } = props;
  useEffect(() => {
    if (touched.current) onDraft?.({ loadKg, reps, rir, feel });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the callback is new on every render
  }, [loadKg, reps, rir, feel]);

  const loadIdx = loadKg === null ? -1 : owned.findIndex((w) => Math.abs(w - loadKg) < 1e-6);
  const stepLoad = (dir: 1 | -1) => {
    if (loadKg === null || owned.length === 0) return;
    if (loadIdx === -1) {
      const nearest = dir === 1 ? owned.find((w) => w > loadKg) : [...owned].reverse().find((w) => w < loadKg);
      if (nearest !== undefined) setLoadKg(nearest);
      return;
    }
    const n = owned[loadIdx + dir];
    if (n !== undefined) setLoadKg(n);
  };

  const effortHint = feel === null ? reserveQuestion(p) : RESERVE_OPTIONS.find((o) => o.rir === Math.min(rir, 3))!.hint;

  const big = props.docked ? " big" : "";
  const repsName = isTime ? "Seconds" : p.unilateral ? "Reps per side" : "Reps";
  const loadName = p.loadType === "band" ? "Band" : isTime ? "Hold" : "Bodyweight";
  const values = { loadKg, reps, rir, feel };
  const actions = (
    <>
      <button type="button" className="btn primary" onClick={() => props.onSave(props.existing ? { ...values, painFlag: pain } : values)}>
        <Icon name="check" size={20} />
        {props.existing ? "Save changes" : `Log set ${setIndex + 1}`}
      </button>
      {props.existing ? (
        <button type="button" className="btn danger" onClick={props.onDelete}>
          Delete
        </button>
      ) : (
        <button type="button" className="btn danger" onClick={() => { if (core.settings.haptics) haptic("warning"); props.onSave({ ...values, painFlag: true }); }} title="Log the set and flag pain">
          <Icon name="alert" size={20} />
          It hurt
        </button>
      )}
    </>
  );
  const body = (
    <>
      {/* The exercise's own header can be scrolled out of view: say what this set is. */}
      {props.docked ? null : <p className="editor-now">{p.name} · set {setIndex + 1}</p>}
      {props.hint && !props.existing ? <Hint id="run.set" /> : null}
      <div className="editor-steppers">
        {p.loadKg !== null && loadKg !== null ? (
          <div className="field">
            <span className="label">Weight{p.loadType === "dumbbell_pair" ? " of each" : p.loadType === "barbell" ? " with the bar" : ""}</span>
            <div className={`stepper${big}`} role="group" aria-label="Weight">
              <button type="button" aria-label="Lighter" onClick={() => { tick(); stepLoad(-1); }} disabled={loadIdx === 0}>−</button>
              <div className="value">
                <b>{loadNumber(loadKg, units)}</b>
                <span>{units}</span>
              </div>
              <button type="button" aria-label="Heavier" onClick={() => { tick(); stepLoad(1); }} disabled={loadIdx === owned.length - 1}>+</button>
            </div>
          </div>
        ) : null}
        <div className="field">
          <div className="spread">
            <span className="label">{repsName}</span>
            {p.loadKg !== null && loadKg !== null ? null : <span className="pill"><Icon name="dumbbell" size={16} />{loadName}</span>}
          </div>
          <div className={`stepper${big}`} role="group" aria-label={isTime ? "Seconds" : "Reps"}>
            <button type="button" aria-label={isTime ? "Fewer seconds" : "Fewer reps"} onClick={() => { tick(); setReps((r) => Math.max(0, r - step)); }}>−</button>
            <div className="value">
              <b>{reps}</b>
            </div>
            <button type="button" aria-label={isTime ? "More seconds" : "More reps"} onClick={() => { tick(); setReps((r) => Math.min(isTime ? 300 : 60, r + step)); }}>+</button>
          </div>
        </div>
      </div>
      {p.loadType === "barbell" && loadKg !== null ? (
        <p className="plates" aria-live="polite" style={{ margin: 0 }}>{plateText(platesFor(loadKg, exercise.barKg, units), units)}</p>
      ) : null}
      {props.existing ? null : <p className="meta small">Stop if you feel sharp pain or joint pain. Tap 'It hurt' to end this exercise for today.</p>}
      {props.existing ? (
        <div className="effort stack" style={{ gap: 6 }}>
          <span className="h3">{isTime ? "Seconds in reserve" : "Reps in reserve"}</span>
          <Seg<string>
            label={isTime ? "Seconds in reserve" : "Reps in reserve"}
            value={feel === null ? undefined : String(Math.min(rir, 3))}
            onChange={(v) => {
              tick();
              const o = RESERVE_OPTIONS.find((x) => String(x.rir) === v)!;
              setRir(o.rir);
              setFeel(o.feel);
            }}
            options={RESERVE_OPTIONS.map((o) => ({ value: String(o.rir), label: reserveLabel(o.rir, p.loadType) }))}
          />
          <span className="effort-hint">{effortHint}</span>
        </div>
      ) : null}
      {props.existing ? (
        <Toggle id={`pain-${p.slot}-${setIndex}`} label="It hurt" hint="Stops this exercise for today. We'll check how it feels next time." checked={pain} onChange={setPain} />
      ) : null}
    </>
  );
  if (props.docked) {
    return (
      <>
        <section className="now" aria-label={`${p.name}, set ${setIndex + 1}`} ref={ref}>
          {props.head}
          {body}
          {props.children}
        </section>
        <div className="dock pair">{actions}</div>
      </>
    );
  }
  return (
    <div className="editor" ref={ref}>
      {body}
      <div className="editor-actions">{actions}</div>
      {props.children}
    </div>
  );
}

const reserveQuestion = (p: Prescription): string => (p.loadType === "time" ? "How many more seconds could you have held that position with good form?" : "How many more reps could you have done with good form?");

/**
 * Asked right after a set is logged: how many good reps were left. One tap answers it. The set is saved
 * either way, and closing this leaves it blank, which changes nothing.
 */
function ReserveSheet(props: { core: Core; active: ActiveSession; slot: string; setIndex: number; onClose: () => void }): React.ReactElement | null {
  const { active, slot, setIndex } = props;
  const { dispatch } = useStore();
  const set = loggedSet(active, slot, setIndex);
  const p = prescriptionsOf(active.plan).find((x) => x.slot === slot);
  if (!set || !p) return null;
  const title = p.loadType === "time" ? "Seconds in reserve" : "Reps in reserve";
  // Words, not a button, at the bottom: a second tap on Log set lands there.
  return (
    <Sheet title={title} onClose={props.onClose}>
      <div>
        <p className="eyebrow accent">{p.name} — set {setIndex + 1} logged</p>
        <p style={{ margin: "6px 0 0" }}>{reserveQuestion(p)}</p>
      </div>
      <ChipGrid<string>
        cols={4}
        label={title}
        value={undefined}
        options={RESERVE_OPTIONS.map((o) => ({ value: String(o.rir), label: reserveLabel(o.rir, p.loadType) }))}
        onChange={(v) => {
          const o = RESERVE_OPTIONS.find((x) => String(x.rir) === v)!;
          if (props.core.settings.haptics) haptic("tick");
          dispatch({ type: "edit", slot, setIndex, values: { loadKg: set.loadKg, reps: set.reps, rir: o.rir, feel: o.feel } });
          props.onClose();
        }}
      />
      <div className="meta small">
        <p style={{ margin: 0 }}>{p.loadType === "time" ? "Aim for 5 to 10 seconds left." : "Aim for 1 or 2 reps left."} Choose 0 if your form slipped.</p>
        <p style={{ margin: "4px 0 0" }}>Close to skip this question.</p>
      </div>
    </Sheet>
  );
}

const SWAP_REASONS: { value: SwapReason; label: string; hint: string }[] = [
  { value: "busy", label: "It's taken", hint: "Different equipment first." },
  { value: "hard", label: "Too hard", hint: "Easier and more stable options first." },
  { value: "balance", label: "Couldn't balance", hint: "Two-sided options first." },
  { value: "dislike", label: "Don't like it", hint: "Same job, other ways." },
];

const PAIN_AREAS = ["Knee", "Hip", "Lower back", "Shoulder", "Elbow", "Wrist", "Neck", "Somewhere else"];

/**
 * After "It hurt": the exercise is done for today. Where it hurt is noted, and the signs that mean
 * stopping the whole workout are spelled out. A gentler alternative is offered next time, after a check-in.
 */
function PainSheet(props: { active: ActiveSession; slot: string; setIndex: number; onClose: () => void }): React.ReactElement {
  const { dispatch } = useStore();
  const area = loggedSet(props.active, props.slot, props.setIndex)?.painArea ?? null;
  return (
    <Sheet title="Exercise stopped" onClose={props.onClose}>
      <div className="banner stop">
        <p className="banner-title"><Icon name="alert" /> Stop the whole workout if</p>
        you have chest pain or pressure, feel faint or dizzy, are unusually short of breath, or the pain is severe, a joint gives way, or it swells. Get medical help for chest pain or fainting.
      </div>
      <button type="button" className="btn danger" onClick={() => { props.onClose(); dispatch({ type: "finish", now: Date.now() }); }}>
        <Icon name="stop" size={18} />
        End workout
      </button>
      <p className="meta">That's it for this exercise today. We'll check how it feels before you try it again.</p>
      <div className="field">
        <span className="label">Where did it hurt?</span>
        <div className="row-wrap" role="group" aria-label="Where it hurt">
          {PAIN_AREAS.map((a) => (
            <button key={a} type="button" className="chip" aria-pressed={area === a} onClick={() => dispatch({ type: "painArea", slot: props.slot, setIndex: props.setIndex, area: area === a ? null : a })}>
              {a}
            </button>
          ))}
        </div>
      </div>
      <p className="meta small">Otherwise carry on with the rest if everything else feels fine. Pain that's sharp or keeps coming back is worth getting checked.</p>
      <div className="dock">
        <button type="button" className="btn primary" onClick={props.onClose}>
          Continue without this exercise
          <Icon name="arrowRight" size={19} />
        </button>
      </div>
    </Sheet>
  );
}

function SwapSheet(props: { core: Core; active: ActiveSession; p: Prescription; reason?: SwapReason; fromPain?: boolean; onClose: () => void }): React.ReactElement {
  const { dispatch, data } = useStore();
  const [reason, setReason] = useState<SwapReason | undefined>(props.reason);
  // A reason the user picked is remembered; the gentler options offered after pain are not "too hard".
  const [chosen, setChosen] = useState(false);
  const [permanent, setPermanent] = useState(false);
  const [sticks, setSticks] = useState(false);
  const ctx = contextFor(props.core);
  const profile = useMemo(() => profileFor(props.core, data.history, Date.now()), [props.core, data.history]);
  const inSession = useMemo(
    () => [...props.active.plan.supersets.flatMap((ss) => ss.items), ...(props.active.plan.finisher ? [props.active.plan.finisher] : [])].map((x) => x.exerciseId),
    [props.active.plan],
  );
  // Options that spare a recently painful area come first; the others are marked.
  const alts = alternativesFor(props.p, ctx, inSession, reason, profile);
  const areasOf = (id: string) => cautionAreasFor(profile, id).map(areaName);
  const allLoadCaution = alts.length > 0 && alts.every((e) => areasOf(e.id).length > 0);
  const pickReason = (r: SwapReason) => {
    setReason(r);
    setChosen(true);
    // Busy equipment is a today problem; not liking an exercise is a for-good one, and so is finding it
    // too hard or unsteady a second time.
    const stick = swapSticks(profile, props.p.exerciseId, r);
    setPermanent(stick);
    setSticks(stick && r !== "dislike");
  };
  return (
    <Sheet title="Swap exercise" onClose={props.onClose}>
      <p className="eyebrow accent">Replacing {props.p.name}</p>
      <div className="field">
        <span className="label">Why swap?</span>
        <div className="grid-2" role="group" aria-label="Why swap">
          {SWAP_REASONS.map((r) => (
            <button key={r.value} type="button" className="chip" aria-pressed={reason === r.value} onClick={() => pickReason(r.value)}>
              {r.label}
            </button>
          ))}
        </div>
        <span className="meta small">{reason ? SWAP_REASONS.find((r) => r.value === reason)!.hint : "Same job, different exercise. Pick one you can do right now."}</span>
      </div>
      <div className="card">
      <label className="toggle" htmlFor="perm">
        <span className="grow">
          <b>Always use this instead</b>
          <span className="meta small" style={{ display: "block" }}>
            {permanent ? "Also applies to future workouts." : "This workout only."}
            {sticks ? " You've chosen this reason before, so we turned this on." : ""}
          </span>
        </span>
        <input id="perm" type="checkbox" role="switch" className="switch" checked={permanent} onChange={(e) => { setPermanent(e.target.checked); setSticks(false); }} />
      </label>
      </div>
      <Section title="Choose a replacement">
        {alts.length === 0 ? <p className="meta">Nothing else does this job with your equipment.</p> : null}
        {props.fromPain && allLoadCaution ? (
          <div className="banner adjust" role="status">
            <b>Every option here works your {areasOf(alts[0]!.id).join(" and ")} too</b>
            Each comes with the same check-in and stays at a steady weight. Skipping it today is fine.
            <div className="row-wrap" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  dispatch({ type: "skipSlot", slot: props.p.slot });
                  props.onClose();
                }}
              >
                Skip it today
              </button>
            </div>
          </div>
        ) : null}
        <div className="card list swap-list">
        {alts.map((e) => (
          <button
            key={e.id}
            type="button"
            className="line"
            onClick={() => {
              dispatch({ type: "swap", slot: props.p.slot, exerciseId: e.id, permanent, now: Date.now(), ...(chosen && reason ? { reason } : {}) });
              props.onClose();
            }}
          >
            <span className="grow">
              <span className="name">
                {e.name}
                {TIER_LABEL[e.tier] ? <span className="example-tag" style={{ marginLeft: 8 }}>{TIER_LABEL[e.tier]}</span> : null}
              </span>
              {e.cue ? <span className="sub">{e.cue}</span> : null}
              {areasOf(e.id).length > 0 ? <span className="sub caution-note">Works your {areasOf(e.id).join(" and ")}: same check-in, steady weight</span> : null}
            </span>
            <Icon name="chevronRight" size={18} />
          </button>
        ))}
        </div>
      </Section>
    </Sheet>
  );
}

type Timer = NonNullable<ActiveSession["timer"]>;

/** The moment a rest or switch ends: a beep, a buzz and, for screen readers, words. */
function TimerEnd(props: { core: Core; active: ActiveSession; now: number }): React.ReactElement {
  const t = props.active.timer!;
  const over = timerRemainingMs(t, props.now, props.active.pausedAt) <= 0;
  const alerted = useRef<number | null>(null);
  // The beep can't be heard by everyone: screen readers announce the end of a rest too.
  const [announce, setAnnounce] = useState("");

  useEffect(() => {
    if (over && alerted.current !== t.endsAt) {
      alerted.current = t.endsAt;
      if (props.core.settings.sound) beep("go");
      if (props.core.settings.haptics) haptic("rest");
      setAnnounce(`${t.kind === "transition" ? "Switch now" : "Rest over"}. Next: ${t.next.replace(" · ", ", ")}`);
    } else if (!over) setAnnounce("");
  }, [over, t.endsAt, t.kind, t.next, props.core.settings.sound, props.core.settings.haptics]);

  return <div className="sr-only" role="alert" aria-atomic="true">{announce}</div>;
}

/** The time left. Tapping it sets how long these countdowns are. */
function TimeButton(props: { t: Timer; remaining: number; onLength: () => void }): React.ReactElement {
  const { t, remaining } = props;
  const over = remaining <= 0;
  return (
    <button type="button" className="timer-time" onClick={props.onLength} aria-label={`${over ? "GO" : clock(remaining)} ${over ? "Rest over" : t.kind === "transition" ? "Switch" : "Rest"} timer. Tap to change the ${t.kind === "transition" ? "switch time" : "rest length"}.`}>
      <span className="t">{over ? "GO" : clock(remaining)}</span>
      <Icon name="pen" size={16} />
    </button>
  );
}

function LengthSheet(props: { t: Timer; onClose: () => void }): React.ReactElement {
  const { dispatch } = useStore();
  const { t } = props;
  return (
    <Sheet title={t.kind === "transition" ? "Switch time" : "Rest length"} onClose={props.onClose}>
      <p className="meta">This becomes your default and updates the current timer. For a one-time change, use −15 s or +15 s.</p>
      <div className="grid-4">
        {(t.kind === "transition" ? [10, 15, 20, 30, 45] : REST_CHOICES).map((s) => (
          <button
            key={s}
            type="button"
            className="chip num"
            aria-pressed={t.durationSec === s}
            onClick={() => {
              dispatch({ type: "settings", settings: t.kind === "transition" ? { transitionSec: s } : { restSec: s } });
              dispatch({ type: "timerLength", seconds: s });
              props.onClose();
            }}
          >
            {s >= 60 ? clock(s * 1000) : `${s}s`}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function AdjustButtons(props: { over: boolean }): React.ReactElement {
  const { dispatch } = useStore();
  return (
    <>
      <button type="button" onClick={() => dispatch({ type: "timerAdjust", deltaSec: -15, now: Date.now() })} disabled={props.over}>−15 s</button>
      <button type="button" onClick={() => dispatch({ type: "timerAdjust", deltaSec: 15, now: Date.now() })}>+15 s</button>
    </>
  );
}

/** The countdown as a card at the top of the screen: when its pop-up was hidden, while paused, and once it's over. */
function TimerCard(props: { active: ActiveSession; now: number; onLength: () => void }): React.ReactElement {
  const { dispatch } = useStore();
  const t = props.active.timer!;
  const remaining = timerRemainingMs(t, props.now, props.active.pausedAt);
  const over = remaining <= 0;
  return (
    <div className={`timer${over ? " up" : ""}`} role="timer" aria-live="off">
      <div className="timer-top">
        <div style={{ minWidth: 0 }}>
          <p className="eyebrow">{over ? (t.kind === "transition" ? "Switch now" : "Rest over") : t.kind === "transition" ? "Switch exercises" : "Rest between rounds"}</p>
          <div className="next">Next · {t.next}</div>
        </div>
        <TimeButton t={t} remaining={remaining} onLength={props.onLength} />
      </div>
      <div className="timer-actions">
        <AdjustButtons over={over} />
        <button type="button" className="go" onClick={() => dispatch({ type: "timerClear" })}>{over ? "Hide" : "Skip"}</button>
      </div>
    </div>
  );
}

/**
 * Between sets: the countdown, and what to get ready for the next one. It covers "Log set", so the next
 * set can't be logged by a stray tap, and only its buttons or the end of the countdown close it.
 */
function RestSheet(props: {
  core: Core;
  active: ActiveSession;
  up: SetRef;
  now: number;
  /** The next set as already part filled in, if it was. */
  draft: SetValues | undefined;
  /** Which note about the last set this shows, for `onRead` once it has been up a while. */
  note: string;
  onRead: (note: string) => void;
  onLength: () => void;
  onHide: () => void;
  onContinue: () => void;
}): React.ReactElement {
  const { core, active, up } = props;
  const t = active.timer!;
  const units = loadUnitsFor(core.profile, core.equipment);
  const p = prescriptionsOf(active.plan).find((x) => x.slot === up.slot);
  const next = props.draft ?? prefill(active, up.slot, up.setIndex);
  const unit = p?.loadType === "time" ? "s" : "reps";
  const { note, onRead } = props;
  useEffect(() => {
    const t = window.setTimeout(() => onRead(note), READ_MS);
    return () => window.clearTimeout(t);
  }, [note, onRead]);
  return (
    <Sheet title={t.kind === "transition" ? "Switch exercises" : "Rest"} className="rest-sheet" closeLabel="Hide timer" stay onClose={props.onHide}>
      <div className="timer big" role="timer" aria-live="off">
        <TimeButton t={t} remaining={timerRemainingMs(t, props.now, active.pausedAt)} onLength={props.onLength} />
        <div className="timer-actions two">
          <AdjustButtons over={false} />
        </div>
      </div>
      {p ? (
        <section className="card stack rest-next" aria-label="Up next">
          <p className="eyebrow accent">Up next · Set {up.setIndex + 1} of {setCount(active, p.slot)}</p>
          <div className="spread">
            <h3 className="h2">{p.name}</h3>
            <PoseBadge id={p.exerciseId} />
          </div>
          <p className="rest-load num">
            {p.loadKg !== null && next.loadKg !== null ? <b>{loadText(next.loadKg, p.loadType, units)}</b> : p.loadType === "band" ? <b>Band</b> : null}
            <span>{p.benchmarkSet && up.setIndex === 0 ? "As many clean reps as you can" : `${next.reps} ${unit}${p.unilateral ? " per side" : ""}`}</span>
          </p>
          {p.loadType === "barbell" && next.loadKg !== null ? <p className="plates">{plateText(platesFor(next.loadKg, getExercise(p.exerciseId).barKg, units), units)}</p> : null}
          {up.setIndex === 0 && up.group > 0 && needsRampSet(p, up.group) ? <p className="meta small">{RAMP}</p> : null}
        </section>
      ) : null}
      <AfterSet core={core} active={active} up={null} waiting={false} />
      <div className="dock">
        <button type="button" className="btn primary" onClick={props.onContinue}>
          Continue to next set
          <Icon name="arrowRight" size={19} />
        </button>
      </div>
    </Sheet>
  );
}
