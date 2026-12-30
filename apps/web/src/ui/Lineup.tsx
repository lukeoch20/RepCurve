import React from "react";
import type { CardioPlan, Prescription, SessionPlan } from "@repcurve/engine";
import type { Units } from "@repcurve/shared";
import { repsUnit } from "../model/format";
import { Icon } from "./common";
import { ExerciseName } from "./ExerciseInfo";
import { useTip } from "./tips";

type CardioSegment = CardioPlan["segments"][number];

function dose(p: Prescription): string {
  const reps = p.loadType === "time" ? `${p.targetReps} s` : `${p.targetReps}`;
  const side = p.unilateral ? "/side" : "";
  return `${p.sets} × ${reps}${side}`;
}

/** One exercise: its place in the session (A1, A2, B1…), its name and its dose. The row opens the how-to. */
function Item(props: { mark: string; id: string; name: string; dose: string; load?: string | undefined; nameRef?: React.Ref<HTMLSpanElement> | undefined; doseRef?: React.Ref<HTMLSpanElement> | undefined }): React.ReactElement {
  return (
    <div className="lineup-item">
      <span className="stamp" aria-hidden="true">{props.mark}</span>
      <span className="what" ref={props.nameRef}><ExerciseName id={props.id} name={props.name} /></span>
      <span className="dose" ref={props.doseRef}>
        <b>{props.dose}</b>
        {props.load ? <><br />{props.load}</> : null}
      </span>
      <Icon name="chevronRight" size={16} />
    </div>
  );
}

/** Compact preview of a strength session: supersets, then the finisher. `tips` points the tutorial at it. */
export function Lineup(props: { plan: SessionPlan; units: Units; tips?: boolean }): React.ReactElement {
  const { plan } = props;
  const pairTip = useTip("today.superset", !!props.tips && (plan.supersets[0]?.items.length ?? 0) > 1);
  const doseTip = useTip("today.dose", !!props.tips);
  const howtoTip = useTip("today.howto", !!props.tips);
  const last = String.fromCharCode(65 + plan.supersets.length);
  return (
    <div className="lineup">
      {plan.supersets.map((ss, g) => (
        <div className="lineup-group" key={ss.label} ref={g === 0 ? pairTip : undefined}>
          {ss.items.map((p, i) => {
            const first = g === 0 && i === 0;
            return (
              <Item
                key={p.slot}
                mark={ss.items.length > 1 ? `${ss.label}${i + 1}` : ss.label}
                id={p.exerciseId}
                name={p.name}
                dose={dose(p)}
                load={p.loadKg !== null ? p.loadDisplay : undefined}
                nameRef={first ? howtoTip : undefined}
                doseRef={first ? doseTip : undefined}
              />
            );
          })}
        </div>
      ))}
      {plan.finisher ? (
        <div className="lineup-group">
          <Item mark={last} id={plan.finisher.exerciseId} name={plan.finisher.name} dose={`${plan.finisher.sets} × ${plan.finisher.targetReps} ${repsUnit(plan.finisher.loadType)}`} />
        </div>
      ) : null}
    </div>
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
