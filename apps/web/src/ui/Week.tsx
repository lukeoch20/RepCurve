import React, { useState } from "react";
import type { SessionPlan } from "@repcurve/engine";
import type { Units } from "@repcurve/shared";
import { exerciseCount, type WeekSession, type WeekSlot } from "../model/plan";
import { cardioLabel, plural } from "../model/format";
import { Icon, type IconName } from "./common";
import { CardioLineup, Lineup } from "./Lineup";

const STATUS: Record<WeekSlot["status"], string> = { done: "done", skipped: "skipped", next: "up next", upcoming: "coming up" };

/** This week's sessions as a row of numbered circles: done, up next, or still to come. */
export function WeekStrip(props: { slots: WeekSlot[] }): React.ReactElement {
  return (
    <ol className="week" aria-label="This week's sessions" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {props.slots.map((s, i) => (
        <li key={s.index} className={`week-day ${s.status}`} aria-label={`Session ${i + 1}: ${s.name}, ${STATUS[s.status]}`}>
          <span className="s" aria-hidden="true">{s.kind === "cardio" ? "Cardio" : "Lift"}</span>
          <span className="k stamp" aria-hidden="true">{s.status === "done" ? <Icon name="check" size={16} strokeWidth={2.2} /> : i + 1}</span>
        </li>
      ))}
    </ol>
  );
}

export function sessionSummary(plan: SessionPlan): string {
  if (plan.kind === "cardio") return `${cardioLabel(plan.cardio)} · ${plan.cardio?.totalMinutes ?? plan.budgetMinutes} min`;
  return `${plural(exerciseCount(plan), "exercise")} · about ${Math.round(plan.estimatedMinutes)} min`;
}

/** Each kind of day has its own emblem. */
const EMBLEM: Record<string, IconName> = {
  A: "fullBody",
  B: "fullBody",
  C: "fullBody",
  push: "push",
  "ppl-push": "push",
  pull: "pull",
  "ppl-pull": "pull",
  upper: "upper",
  lower: "lower",
  legs: "lower",
  cardio: "run",
};

export function emblemFor(plan: Pick<SessionPlan, "kind" | "variant">): IconName {
  return EMBLEM[plan.variant] ?? (plan.kind === "cardio" ? "run" : "dumbbell");
}

/** One session of the week; tap to see what's in it. */
export function SessionRow(props: { session: WeekSession; units: Units }): React.ReactElement {
  const { session } = props;
  const [open, setOpen] = useState(false);
  const over = session.status === "done" || session.status === "skipped";
  const when = session.status === "next" ? "Up next" : session.status === "done" ? "Done" : session.status === "skipped" ? "Skipped" : null;
  return (
    <div>
      <button type="button" className={`line session-row${session.status === "next" ? " current" : ""}${over ? " done" : ""}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="tile-icon"><Icon name={emblemFor(session.plan)} /></span>
        <span className="grow">
          <span className="name">{session.name}</span>
          <span className="sub">{sessionSummary(session.plan)}</span>
        </span>
        {when ? <span className="pill">{session.status === "done" ? <Icon name="check" size={14} /> : null}{when}</span> : null}
        <span className="chev"><Icon name="chevronRight" size={18} /></span>
      </button>
      {open ? (
        <div className="session-detail">
          {session.plan.kind === "strength" ? <Lineup plan={session.plan} units={props.units} /> : <CardioLineup plan={session.plan} />}
        </div>
      ) : null}
    </div>
  );
}
