import React, { useMemo, useState } from "react";
import { displayLoad, type Units } from "@repcurve/shared";
import { badges, equivalent, lifetimeMovedKg, liftLevel, monthCalendar, type Badge, type Challenge } from "../model/gamify";
import type { LiftSeries } from "../model/progress";
import type { Core, SessionRecord } from "../model/types";
import { Hero, Icon, Section, Sheet } from "./common";

const TIER_LABEL = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum" } as const;

/** A badge's scalloped edge: sixteen points round a circle. */
const EDGE = "M40.0 2.0L46.4 7.6L54.5 4.9L58.3 12.6L66.9 13.1L67.4 21.7L75.1 25.5L72.4 33.6L78.0 40.0L72.4 46.4L75.1 54.5L67.4 58.3L66.9 66.9L58.3 67.4L54.5 75.1L46.4 72.4L40.0 78.0L33.6 72.4L25.5 75.1L21.7 67.4L13.1 66.9L12.6 58.3L4.9 54.5L7.6 46.4L2.0 40.0L7.6 33.6L4.9 25.5L12.6 21.7L13.1 13.1L21.7 12.6L25.5 4.9L33.6 7.6Z";

/** A badge: its tier's colour and a short mark, or greyed while it's still to earn. */
export function Medal(props: { badge: Pick<Badge, "mark" | "tier" | "earned">; size?: number }): React.ReactElement {
  const s = props.size ?? 68;
  const { mark, tier, earned } = props.badge;
  return (
    <svg width={s} height={s} viewBox="0 0 80 80" aria-hidden="true" className={`medal ${earned ? tier : "locked"}`} fill="var(--tier)" stroke="var(--edge)" strokeWidth="1.8" strokeLinejoin="round">
      <path d={EDGE} />
      <circle cx="40" cy="40" r="29" />
      <circle cx="40" cy="40" r="25" strokeWidth="1.1" strokeDasharray="2 2" />
      <path d="M40 13l2 5 5 .4-4 3 1 5-4-3-4 3 1-5-4-3 5-.4z" fill="var(--edge)" stroke="none" />
      <text className={mark.length > 3 ? "long" : undefined} x="40" y="51" textAnchor="middle" stroke="none">{mark}</text>
      <path d="M28 56h24l-3 3H31z" fill="var(--edge)" stroke="none" />
    </svg>
  );
}

const shortDate = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** The badges: earned ones first (newest first), then the ones closest to being earned. The first six, or `all` of them. */
export function TrophyShelf(props: { core: Core; history: SessionRecord[]; all?: boolean; onOpen?: () => void }): React.ReactElement {
  const all = useMemo(() => badges(props.history, props.core), [props.history, props.core]);
  const [open, setOpen] = useState<Badge | null>(null);
  const earned = all.filter((b) => b.earned).sort((a, b) => b.earned!.at - a.earned!.at);
  const locked = all.filter((b) => !b.earned).sort((a, b) => b.progress!.have / b.progress!.need - a.progress!.have / a.progress!.need);
  const shown = props.all ? [...earned, ...locked] : [...earned, ...locked].slice(0, 6);
  const grid = (
    <div className="trophies">
      {shown.map((b) => (
        <button key={b.id} type="button" className={`trophy${b.earned ? "" : " locked"}`} onClick={() => setOpen(b)} aria-label={`${b.name}: ${b.earned ? `earned ${shortDate(b.earned.at)}` : `locked, ${b.progress!.have} of ${b.progress!.need}`}`}>
          <Medal badge={b} />
          <span className="trophy-name">{b.name}</span>
          {b.earned ? null : <span className="trophy-bar" aria-hidden="true"><i style={{ width: `${(b.progress!.have / b.progress!.need) * 100}%` }} /></span>}
        </button>
      ))}
    </div>
  );
  const sheet = open ? (
    <Sheet title={open.earned ? "Badge earned" : "Still to earn"} onClose={() => setOpen(null)}>
      <div className="stack" style={{ alignItems: "center", textAlign: "center" }}>
        <Medal badge={open} size={150} />
        <h3 className="title">{open.name}</h3>
        <p className="prose">{open.how}.</p>
        <p className="meta small">
          {open.earned ? `${TIER_LABEL[open.tier]} · earned ${shortDate(open.earned.at)}` : `${TIER_LABEL[open.tier]} · ${open.progress!.have.toLocaleString()} of ${open.progress!.need.toLocaleString()} so far`}
        </p>
      </div>
    </Sheet>
  ) : null;
  if (props.all) {
    return (
      <>
        <Hero eyebrow="Collection" title={`${earned.length} of ${all.length}`} art="flag"><p className="meta">Newest first, then the closest to earn.</p></Hero>
        {grid}
        {sheet}
      </>
    );
  }
  return (
    <Section
      title="Trophies"
      action={
        <button type="button" className="link" onClick={props.onOpen} aria-label={`${earned.length} of ${all.length} earned. Open the trophy case`}>
          <Icon name="cup" size={19} />
          {earned.length} of {all.length}
        </button>
      }
    >
      {grid}
      {sheet}
    </Section>
  );
}

/** This month's goal as a bar. Compact for Today. */
export function ChallengeCard(props: { challenge: Challenge; compact?: boolean }): React.ReactElement {
  const c = props.challenge;
  const pct = Math.min(1, c.done / c.target);
  const left = c.target - c.done;
  const line = c.complete
    ? `Done! ${c.done} workouts this month.`
    : `${left} to go · ${c.daysLeft} ${c.daysLeft === 1 ? "day" : "days"} left`;
  return (
    <section className={props.compact ? "challenge compact" : "card stack challenge"} style={props.compact ? undefined : { gap: 10 }} aria-label={`${c.month} challenge`}>
      <div className="spread">
        <span className={props.compact ? "eyebrow" : "h3"}>{c.month} challenge</span>
        <span className="num" style={{ fontWeight: 700 }}>{c.done} / {c.target}</span>
      </div>
      <div className="challenge-bar" role="progressbar" aria-valuemin={0} aria-valuemax={c.target} aria-valuenow={Math.min(c.done, c.target)} aria-label={`${c.done} of ${c.target} workouts`}>
        <i style={{ width: `${pct * 100}%` }} />
      </div>
      <span className="meta small">{line}</span>
    </section>
  );
}

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

/** A month of workouts: filled days for lifting, ringed days for cardio. */
export function CalendarCard(props: { history: SessionRecord[]; now: number }): React.ReactElement {
  const today = new Date(props.now);
  const [ym, setYm] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const firstDone = props.history.filter((r) => !r.skipped).reduce((t, r) => Math.min(t, r.finishedAt), props.now);
  const earliest = new Date(firstDone);
  const atStart = ym.y < earliest.getFullYear() || (ym.y === earliest.getFullYear() && ym.m <= earliest.getMonth());
  const atEnd = ym.y > today.getFullYear() || (ym.y === today.getFullYear() && ym.m >= today.getMonth());
  const weeks = monthCalendar(props.history, ym.y, ym.m, props.now);
  const count = weeks.flat().filter((d) => d && (d.strength || d.cardio)).length;
  const label = new Date(ym.y, ym.m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const step = (dir: number) => setYm(({ y, m }) => ({ y: m + dir < 0 ? y - 1 : m + dir > 11 ? y + 1 : y, m: (m + dir + 12) % 12 }));
  return (
    <section className="card stack" style={{ gap: 10 }}>
      <div className="card-head">
        <h2 className="h3">{label}</h2>
        <div className="row" style={{ gap: 4 }}>
          <button type="button" className="icon-btn" aria-label="Previous month" disabled={atStart} onClick={() => step(-1)}><Icon name="chevronLeft" size={16} /></button>
          <button type="button" className="icon-btn" aria-label="Next month" disabled={atEnd} onClick={() => step(1)}><Icon name="chevronRight" size={16} /></button>
        </div>
      </div>
      <div className="calendar" role="img" aria-label={`${label}: ${count} days with a workout`}>
        {WEEKDAYS.map((d, i) => <span key={i} className="cal-head" aria-hidden="true">{d}</span>)}
        {weeks.flat().map((d, i) =>
          d ? (
            <span key={i} className={`cal-day${d.strength ? " lift" : d.cardio ? " cardio" : ""}${d.today ? " today" : ""}`}>
              {d.day}
            </span>
          ) : (
            <span key={i} aria-hidden="true" />
          ),
        )}
      </div>
      <p className="meta small"><span className="cal-key lift" /> lifting <span className="cal-key cardio" /> cardio · {count} workout {count === 1 ? "day" : "days"} in {label.split(" ")[0]}</p>
    </section>
  );
}

/** Every lift's best, with its level. */
export function RecordsWall(props: { lifts: LiftSeries[]; units: Units }): React.ReactElement {
  const [showAll, setShowAll] = useState(false);
  const rows = props.lifts.map((l) => {
    const best = Math.max(...l.points.map((p) => p.y));
    const value = l.metric === "e1rm" ? displayLoad(Math.round(best * 10) / 10, props.units) : best;
    return { l, value, level: liftLevel(l), unit: l.metric === "e1rm" ? `${props.units} est. max` : "reps" };
  });
  const shown = showAll ? rows : rows.slice(0, 5);
  return (
    <Section title="Personal records">
      <div className="card list">
        {shown.map(({ l, value, level, unit }) => (
          <div key={l.id} className="lift">
            <div>
              <div className="name">{l.name}</div>
              <div className="now num">{Math.round(value * 10) / 10} {unit}</div>
            </div>
            <span className="level-chip num">Level {level}</span>
          </div>
        ))}
      </div>
      {rows.length > 5 ? (
        <button type="button" className="link" style={{ alignSelf: "flex-start" }} onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
          {showAll ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      ) : null}
      <p className="meta small">Each lift levels up with every 5% on its estimated max, or 2 more reps on bodyweight moves.</p>
    </Section>
  );
}

/** Everything you've lifted, in everyday objects. */
export function LifetimeCard(props: { history: SessionRecord[]; units: Units }): React.ReactElement | null {
  const kg = lifetimeMovedKg(props.history);
  if (kg <= 0) return null;
  const like = equivalent(kg);
  return (
    <Hero compact eyebrow="Lifted in total" title={<span className="num">{Math.round(displayLoad(kg, props.units)).toLocaleString()} {props.units}</span>} art="bell">
      {like ? <p className="meta">That's {like}.</p> : null}
    </Hero>
  );
}
