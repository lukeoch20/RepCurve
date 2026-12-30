import React from "react";
import type { ExerciseChange } from "@repcurve/engine";
import { findExercise } from "@repcurve/exercises";
import { displayLoad, formatLoad } from "@repcurve/shared";
import type { Units } from "@repcurve/shared";
import { celebrate } from "../model/celebrate";
import { equivalent, levelUps, newBadges } from "../model/gamify";
import { Medal } from "./Trophies";
import { LookUnlocked } from "./Looks";
import type { Core, SessionRecord } from "../model/types";
import { useStore } from "../store/useAppStore";
import { Hero, Icon, Logo, Section } from "./common";
import { useTip } from "./tips";
import { askForRating } from "../platform/native";
import { saveToHealth } from "../platform/healthSync";
import { IS_NATIVE } from "../platform/runtime";

const UP = new Set(["load_up", "ladder_up", "widen_range"]);
const DOWN = new Set(["load_down", "ladder_down", "pain"]);

/** Symbol and colour for each kind of change: a rep more is a small step up; a noted tough session changes nothing yet. */
function marker(action: string): { arrow: string; cls: string } {
  if (action === "calibrated") return { arrow: "◎", cls: "cal" };
  if (UP.has(action)) return { arrow: "▲", cls: "up" };
  if (action === "add_rep") return { arrow: "+", cls: "up" };
  if (DOWN.has(action)) return { arrow: "▼", cls: "down" };
  return { arrow: "=", cls: "" };
}

const nameOf = (id: string) => findExercise(id)?.name ?? id;

function nextText(c: ExerciseChange, units: Units): string {
  const loadType = findExercise(c.nextExerciseId)?.loadType ?? "dumbbell_pair";
  const reps = loadType === "time" ? `${c.next.targetReps} s` : `${c.next.targetReps} reps`;
  return c.next.loadKg !== null ? `${formatLoad(c.next.loadKg, loadType, units)} × ${reps}` : reps;
}

export function Finished(props: { record: SessionRecord; core: Core; history: SessionRecord[]; units: Units }): React.ReactElement {
  const { dispatch } = useStore();
  const r = props.record;
  const { units } = props;
  const changes = r.changes.filter((c) => c.action !== "skipped");
  const nextTip = useTip("finished.next", changes.length > 0);
  const c = React.useMemo(() => celebrate(r, props.history, props.core), [r, props.history, props.core]);
  const moved = Math.round(displayLoad(c.movedKg, units));
  const like = equivalent(c.movedKg);
  const earned = React.useMemo(() => newBadges(r, props.history, props.core), [r, props.history, props.core]);
  const levels = React.useMemo(() => (r.kind === "strength" ? levelUps(r, props.history) : []), [r, props.history]);
  // The session screen was scrolled; the celebration starts at the top.
  // A block body, so the effect returns nothing: newer Chrome hands back a promise from scrollTo,
  // and React would try to call it as the effect's cleanup.
  React.useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  // App Store app: the workout goes to Apple Health (when turned on), and after a few
  // workouts or a new record, iOS may ask for a rating (it decides whether and how often).
  React.useEffect(() => {
    if (!IS_NATIVE) return;
    void saveToHealth(r, c.calories);
    if (c.count === 3 || c.count === 10 || (c.count > 3 && c.records.length > 0)) void askForRating();
    // Once per finished session.
  }, [r.id]);
  const stats: [string, string][] = [
    [c.minutes > 0 ? String(c.minutes) : "<1", c.minutes === 1 ? "minute" : "minutes"],
    ...(r.kind === "strength" ? [[String(c.sets), "sets"] as [string, string]] : r.cardio ? [[`${r.cardio.effort}/10`, "effort"] as [string, string]] : []),
    ...(moved > 0 ? [[moved.toLocaleString(), `${units} moved`] as [string, string]] : []),
    ...(c.calories > 0 ? [[`~${c.calories}`, "calories"] as [string, string]] : []),
  ];
  return (
    <main className="app has-dock stack-lg">
      <Confetti />
      <div className="mast"><Logo /></div>
      <Hero heading={1} className="celebrate-hero" eyebrow={`${r.name} / session ${r.index + 1}`} title={c.headline}>
        <p className="meta">{c.message}</p>
      </Hero>

      <section className={`card celebrate-stats${stats.length > 3 ? " four" : ""}`} aria-label="This session">
        {stats.map(([value, label]) => (
          <div key={label} className="stat"><b className="num">{value}</b><span>{label}</span></div>
        ))}
      </section>
      {like && moved > 0 ? <p className="meta celebrate-like">You moved {like} today.</p> : null}

      {c.records.length > 0 ? (
        <Section title={c.records.length === 1 ? "Personal record" : "Personal records"}>
          <div className="card list lines">
            {c.records.map((rec) => (
              <div key={rec.exerciseId} className="line">
                <span className="tile-icon"><Icon name="cup" /></span>
                <span className="grow">
                  <span className="name">{rec.name}</span>
                  <span className="sub">
                    {rec.loadKg !== null ? `${formatLoad(rec.loadKg, findExercise(rec.exerciseId)?.loadType ?? "dumbbell_pair", units)} × ${rec.reps}` : `${rec.reps} reps`} · your best yet
                  </span>
                </span>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {changes.length > 0 ? (
        <Section title="Next time" tipRef={nextTip}>
          <div className="card list">
            {changes.map((c) => {
              const { arrow, cls } = marker(c.action);
              const moved = c.nextExerciseId !== c.exerciseId;
              return (
                <div key={c.slot} className={`change ${cls}`}>
                  <span className="arrow" aria-hidden="true">{arrow}</span>
                  <div>
                    <div style={{ fontWeight: 700 }}>
                      {moved ? `${nameOf(c.exerciseId)} → ${nameOf(c.nextExerciseId)}` : nameOf(c.exerciseId)}
                    </div>
                    <div className="next">{nextText(c, props.units)}</div>
                    {c.reason ? <div className="why-text">{c.reason}</div> : null}
                  </div>
                </div>
              );
            })}
          </div>
        </Section>
      ) : r.kind === "strength" ? (
        <p className="meta">Nothing logged, so nothing changes for next time.</p>
      ) : (
        <div className="banner info">
          <b>Cardio logged</b>
          Cardio sessions build a little each week, and the next one adjusts to how hard you said this felt.
        </div>
      )}

      {levels.length > 0 ? (
        <Section title="Level up!">
          <div className="card list">
            {levels.map((l) => (
              <div key={l.exerciseId} className="lift">
                <div className="name">{l.name}</div>
                <span className="level-chip num">Level {l.level}</span>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      <Section title="This week" action={c.streakWeeks > 1 ? <span className="streak num">{c.streakWeeks}-week streak</span> : undefined}>
        <div className="card stack">
          <div className="week-dots" role="img" aria-label={`${c.week.done} of ${c.week.planned} sessions done this week`}>
            {Array.from({ length: Math.max(c.week.planned, c.week.done) }, (_, i) => (
              <span key={i} className={i < c.week.done ? "on" : ""} />
            ))}
          </div>
          <p className="meta small num">
            {c.week.done >= c.week.planned ? `All ${c.week.planned} done this week.` : `${c.week.done} of ${c.week.planned} done this week.`} {c.count} {c.count === 1 ? "workout" : "workouts"} so far.
          </p>
        </div>
      </Section>

      {earned.length > 0 ? (
        <Section title={earned.length === 1 ? "New badge!" : `${earned.length} new badges!`} className="new-badges">
          <div className="trophies">
            {earned.map((b) => (
              <div key={b.id} className="trophy">
                <Medal badge={b} size={68} />
                <span className="trophy-name">{b.name}</span>
                <span className="meta small" style={{ textAlign: "center" }}>{b.how}</span>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      <LookUnlocked record={r} history={props.history} core={props.core} />

      <Section title="Why it matters">
        <ul className="howto-list card list">
          {c.benefits.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
        {c.calories > 0 ? <p className="meta small">Calories are an estimate from your body weight, time and the kind of session.</p> : null}
      </Section>

      <div className="dock">
        <button type="button" className="btn primary" onClick={() => dispatch({ type: "dismissFinished" })}>
          Back to Today
          <Icon name="home" size={19} />
        </button>
      </div>
    </main>
  );
}

/** A short burst of confetti in the app's colours. Nothing moves when reduced motion is on. */
function Confetti(): React.ReactElement {
  const pieces = Array.from({ length: 28 }, (_, i) => {
    // Spread evenly, with a little fixed variety so it doesn't look like a grid.
    const left = ((i * 37) % 100) + ((i * 7) % 5);
    const delay = ((i * 53) % 40) / 100;
    const drift = ((i * 29) % 60) - 30;
    const turn = ((i * 97) % 720) - 360;
    return (
      <i
        key={i}
        style={{ left: `${left}%`, animationDelay: `${delay}s`, ["--drift" as string]: `${drift}px`, ["--turn" as string]: `${turn}deg` } as React.CSSProperties}
        className={`c${i % 4}`}
      />
    );
  });
  return <div className="confetti" aria-hidden="true">{pieces}</div>;
}
