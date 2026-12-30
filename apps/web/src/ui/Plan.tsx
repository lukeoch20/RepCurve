import React, { useMemo, useState } from "react";
import { MUSCLES } from "@repcurve/engine";
import { loadUnitsFor } from "@repcurve/shared";
import { plural } from "../model/format";
import { contextFor, currentProgram, weekSessions } from "../model/plan";
import type { Core, SessionRecord } from "../model/types";
import { Hero, LineButton, Section, TopBar } from "./common";
import { ExerciseLibrary } from "./ExerciseInfo";
import { MobilitySection } from "./Mobility";
import { PlanExplanation } from "./PlanExplanation";
import { SessionRow } from "./Week";

const MUSCLE_NAMES: Record<string, string> = {
  quads: "Quads", glutes: "Glutes", hamstrings: "Hamstrings", chest: "Chest", shoulders: "Shoulders",
  triceps: "Triceps", biceps: "Biceps", back: "Back", core: "Core", calves: "Calves",
};

/** One line on what the engine changed after the latest session, so adjustments are visible. */
function adjustmentSummary(history: SessionRecord[]): { title: string; detail: string } {
  const last = [...history].reverse().find((r) => !r.skipped && r.kind === "strength" && r.changes.length > 0);
  if (!last) return { title: "Adjusts as you go", detail: "Weights, reps and exercises update after every session from what you log." };
  const acted = last.changes.filter((c) => c.action !== "skipped");
  const up = acted.filter((c) => ["load_up", "ladder_up", "widen_range", "add_rep"].includes(c.action)).length;
  const down = acted.filter((c) => ["load_down", "ladder_down", "pain"].includes(c.action)).length;
  const parts = [up > 0 ? `${plural(up, "exercise")} moved up` : "", down > 0 ? `${plural(down, "exercise")} eased off` : ""].filter(Boolean);
  return {
    title: "Auto-adjusted for you",
    detail: parts.length > 0 ? `After your last session: ${parts.join(", ")}.` : "After your last session your plan held steady: same weights and targets.",
  };
}

export function Plan(props: { core: Core; history: SessionRecord[] }): React.ReactElement {
  const { core, history } = props;
  // Volume comes from the sessions as the user gets them now, so progress that changes them shows here.
  const program = useMemo(() => currentProgram(core), [core]);
  const { week, sessions } = useMemo(() => weekSessions(core, history, Date.now()), [core, history]);
  const units = loadUnitsFor(core.profile, core.equipment);
  const adjusted = adjustmentSummary(history);
  const [volume, setVolume] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const available = useMemo(() => new Set(contextFor(core).pool.exercises.map((e) => e.id)), [core]);
  const [lo, hi] = program.volumeTarget;
  const max = Math.max(hi + 4, ...MUSCLES.map((m) => program.weeklyVolume[m]));
  const done = sessions.filter((s) => s.status === "done").length;
  const skipped = sessions.filter((s) => s.status === "skipped").length;
  const go = (v: boolean) => {
    setVolume(v);
    window.scrollTo(0, 0);
  };

  if (volume) {
    return (
      <div className="stack-lg">
        <TopBar label="Plan" onBack={() => go(false)} />
        <h1 className="title">Your training mix</h1>
        <PlanExplanation lines={program.explanation} />
        <Section title="Weekly hard sets">
          <div className="card muscles">
            {MUSCLES.filter((m) => program.weeklyVolume[m] > 0).map((m) => {
              const v = program.weeklyVolume[m];
              return (
                <div className="muscle" key={m}>
                  <span>{MUSCLE_NAMES[m]}</span>
                  <span className="bar" role="img" aria-label={`${MUSCLE_NAMES[m]}: ${v} sets`}>
                    <span className="band" style={{ left: `${(lo / max) * 100}%`, width: `${((hi - lo) / max) * 100}%` }} />
                    <i style={{ width: `${(v / max) * 100}%` }} />
                  </span>
                  <span className="v">{Number.isInteger(v) ? v : v.toFixed(1)}</span>
                </div>
              );
            })}
          </div>
          <p className="meta small">The shaded band is the useful range for your level ({lo}–{hi}). Secondary muscles count as half a set.</p>
          <p className="meta small">
            Plan numbers come from training research: weekly hard sets drive muscle growth with diminishing returns, sets taken close to failure count most, and short sessions work when the weekly total is there.
          </p>
        </Section>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <header className="stack">
        <p className="eyebrow accent">Training plan</p>
        <h1 className="title">Your week</h1>
      </header>

      <Hero compact art="flag" eyebrow={`Week ${week}`} title={`${done} of ${sessions.length} done${skipped > 0 ? ` · ${skipped} skipped` : ""}`}>
        <div className="ticks" aria-hidden="true">
          {sessions.map((s) => <i key={s.index} className={s.status === "done" ? "on" : ""} />)}
        </div>
        <p className="meta">{core.profile.daysPerWeek} days × {core.profile.minutesPerSession} minutes</p>
      </Hero>

      <Section title="Schedule">
        <section className="card list lines" aria-label={`Week ${week} sessions`}>
          {sessions.map((s) => (
            <SessionRow key={s.index} session={s} units={units} />
          ))}
        </section>
        <p className="meta small">If you miss a day, pick up where you left off.</p>
      </Section>

      <div className="card list">
        <LineButton icon="progress" name="Training volume" sub="Sets per muscle and how the plan works" onClick={() => go(true)} />
        <LineButton icon="book" name="Exercise library" sub="Filter by gear or muscle" onClick={() => setLibraryOpen(true)} />
      </div>

      <div className="banner info">
        <b>{adjusted.title}</b>
        {adjusted.detail}
      </div>

      <MobilitySection core={core} history={history} />
      {libraryOpen ? <ExerciseLibrary available={available} onClose={() => setLibraryOpen(false)} /> : null}
    </div>
  );
}
