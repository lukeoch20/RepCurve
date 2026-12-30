import React from "react";
import type { CardioPlan, SessionPlan } from "@repcurve/engine";
import type { Units } from "@repcurve/shared";
import { dose, doseGuide } from "../model/doseGuide";
import { repsUnit } from "../model/format";
import { Fold, Icon } from "./common";
import { ExerciseName } from "./ExerciseInfo";

type CardioSegment = CardioPlan["segments"][number];

/** One exercise: its place in the session (A1, A2, B1…), its name and its dose. The row opens the how-to. */
function Item(props: { mark: string; id: string; name: string; dose: string; load?: string | undefined; onOpen?: (() => void) | undefined }): React.ReactElement {
  return (
    <div className="lineup-item">
      <span className="stamp" aria-hidden="true">{props.mark}</span>
      <span className="what"><ExerciseName id={props.id} name={props.name} onOpen={props.onOpen} /></span>
      <span className="dose">
        <b>{props.dose}</b>
        {props.load ? <><br />{props.load}</> : null}
      </span>
      <Icon name="chevronRight" size={16} />
    </div>
  );
}

/** Compact preview of a strength session: supersets, then the finisher. `onGuide` runs when an exercise's guide is opened. */
export function Lineup(props: { plan: SessionPlan; units: Units; onGuide?: () => void }): React.ReactElement {
  const { plan } = props;
  const last = String.fromCharCode(65 + plan.supersets.length);
  return (
    <div className="lineup">
      {plan.supersets.map((ss) => (
        <div className="lineup-group" key={ss.label}>
          {ss.items.map((p, i) => (
            <Item
              key={p.slot}
              mark={ss.items.length > 1 ? `${ss.label}${i + 1}` : ss.label}
              id={p.exerciseId}
              name={p.name}
              dose={dose(p)}
              load={p.loadKg !== null ? p.loadDisplay : undefined}
              onOpen={props.onGuide}
            />
          ))}
        </div>
      ))}
      {plan.finisher ? (
        <div className="lineup-group">
          <Item mark={last} id={plan.finisher.exerciseId} name={plan.finisher.name} dose={`${plan.finisher.sets} × ${plan.finisher.targetReps} ${repsUnit(plan.finisher.loadType)}`} onOpen={props.onGuide} />
        </div>
      ) : null}
    </div>
  );
}

/** What the lineup's numbers and labels mean, for anyone who asks. */
export function DoseGuide(props: { plan: SessionPlan }): React.ReactElement | null {
  const lines = doseGuide(props.plan);
  if (lines.length === 0) return null;
  return (
    <Fold title={props.plan.supersets.some((s) => s.items.length > 1) ? "Sets, reps & pairs" : "Sets & reps"}>
      {lines.map((l) => <p key={l} style={{ margin: 0 }}>{l}</p>)}
    </Fold>
  );
}

const INTENT: Record<string, string> = { warmup: "Warm-up", cooldown: "Cool-down", hard: "Hard", easy: "Easy" };

/** How hard each part is, as bars as wide as the part is long. `at` dims what's already done. */
export function EffortRuler(props: { segments: CardioSegment[]; at?: number }): React.ReactElement {
  const { segments, at } = props;
  const efforts = segments.map((s) => s.effort);
  const [low, high] = [Math.min(...efforts), Math.max(...efforts)];
  return (
    <div className="stack">
      <div className="ruler" role="img" aria-label={low === high ? `Effort ${low} out of 10 throughout` : `Effort from ${low} to ${high} out of 10`}>
        {segments.map((s, i) => (
          <i key={i} className={`${s.effort === high && low !== high ? "" : "easy"}${at !== undefined && i < at ? " dim" : ""}`} style={{ flex: `${s.minutes} 1 0`, height: `${s.effort * 10}%` }} />
        ))}
      </div>
      <div className="spread meta small">
        <span>{low === high ? "Steady" : "Easy"} · {low}/10</span>
        {low === high ? null : <span>Hard · {high}/10</span>}
      </div>
    </div>
  );
}

export function CardioLineup(props: { plan: SessionPlan }): React.ReactElement | null {
  const c = props.plan.cardio;
  if (!c) return null;
  return (
    <div className="lineup">
      {c.segments.map((s, i) => (
        <div className="lineup-item" key={i}>
          <span className="what">
            {INTENT[s.intent] ?? "Steady"}
            {s.note ? <span className="meta small" style={{ display: "block", fontWeight: 400 }}>{s.note}</span> : null}
          </span>
          <span className="dose">
            <b>{s.minutes} min</b><br />effort {s.effort}/10
          </span>
        </div>
      ))}
    </div>
  );
}
