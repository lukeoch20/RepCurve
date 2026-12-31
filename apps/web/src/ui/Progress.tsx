import React, { useMemo, useState } from "react";
import { displayLoad, loadUnitsFor } from "@repcurve/shared";
import type { Units } from "@repcurve/shared";
import { dayLabel } from "../model/format";
import { weekStreak } from "../model/plan";
import { change, inRange, liftForecast, liftSeries, weeklyAdherence, type LiftSeries, type Range } from "../model/progress";
import { userProjection, weeksSince } from "../model/projection";
import type { Core, SessionRecord } from "../model/types";
import { Hero, Icon, LineButton, Section, Seg, TopBar } from "./common";
import { ProjectionCard } from "./ProjectionCard";
import { daysPerWeekAt, scheduleOf } from "../model/schedule";
import { ActivityCard } from "./ActivityCard";
import { ShareBars, TrendChart } from "./charts";
import { CalendarCard, ChallengeCard, LifetimeCard, RecordsWall, TrophyShelf } from "./Trophies";
import { monthChallenge } from "../model/gamify";
import { NextLook } from "./Looks";
import { shareCard, type ShareCard as ShareCardData } from "../model/share";
import { ShareSheet } from "./ShareCard";
import { KnowsLink } from "./Knows";
import { MobilityProgress } from "./Mobility";
import { StrengthCard } from "./StrengthCard";
import { dateTicks, pct, shortDate } from "./dates";
import { strengthScore } from "../model/strength";
import { weightLog } from "../model/weightLog";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Pages opened from Progress. */
type Page = "trophies" | "log" | "ahead" | "calendar";

export function Progress(props: { core: Core; history: SessionRecord[]; onToday: () => void }): React.ReactElement {
  const { core, history } = props;
  const now = Date.now();
  const units = loadUnitsFor(core.profile, core.equipment);
  const lifts = useMemo(() => liftSeries(history), [history]);
  const [range, setRange] = useState<Range>("12w");
  const [liftId, setLiftId] = useState<string | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [sharing, setSharing] = useState<ShareCardData | null>(null);
  const lift = lifts.find((l) => l.id === liftId) ?? lifts[0] ?? null;
  const done = history.filter((r) => !r.skipped);
  const minutes = done.reduce((n, r) => n + r.activeMinutes, 0);
  const streak = weekStreak(history, now);
  // Recomputed at least hourly, so weeks-in and adherence stay current.
  const hour = Math.floor(now / 3_600_000);
  const strength = useMemo(() => strengthScore(history, weightLog(core, Date.now()), Date.now()), [core, history]);
  const projection = useMemo(() => userProjection(core, history, hour * 3_600_000), [core, history, hour]);

  const go = (p: Page | null) => {
    setPage(p);
    window.scrollTo(0, 0);
  };
  // A per-lift scenario needs a few sessions of that lift first; with less it's all assumption.
  const forecast = lift && lift.metric === "e1rm" && lift.points.length >= 3 ? lift : null;

  if (page) {
    return (
      <div className="stack-lg">
        <TopBar label="Progress" onBack={() => go(null)} />
        <h1 className="title">{{ trophies: "Trophy case", log: "Your log", ahead: "The next 12 weeks", calendar: "Your calendar" }[page]}</h1>
        {page === "trophies" ? <TrophyShelf core={core} history={history} all /> : null}
        {page === "log" ? (
          <>
            <LifetimeCard history={history} units={units} />
            {lifts.length > 0 ? <RecordsWall lifts={lifts} units={units} /> : null}
            <Section title="History">
              <div className="card list">
                {history.length === 0 ? <p className="meta" style={{ paddingBlock: 14 }}>No sessions yet.</p> : null}
                {[...history].reverse().slice(0, showAll ? 200 : 8).map((r) => (
                  <div key={r.id} className="lift">
                    <div>
                      <div className="name">{r.name}{r.skipped ? " · skipped" : ""}</div>
                      <div className="now">
                        {dayLabel(r.finishedAt, now)} · {r.activeMinutes} min
                        {r.kind === "strength" && !r.skipped ? ` · ${r.sets.length} sets` : ""}
                        {r.cardio ? ` · effort ${r.cardio.effort}/10` : ""}
                      </div>
                    </div>
                    <span className="meta small num">#{r.index + 1}</span>
                  </div>
                ))}
              </div>
              {history.length > 8 ? (
                <button type="button" className="link" style={{ alignSelf: "flex-start" }} onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
                  {showAll ? "Show fewer" : `Show all ${history.length}`}
                </button>
              ) : null}
            </Section>
          </>
        ) : null}
        {page === "ahead" ? (
          <>
            {forecast ? <Forecast lift={forecast} core={core} now={now} units={units} projection={projection} /> : null}
            <ProjectionCard projection={projection} units={core.profile.units} />
          </>
        ) : null}
        {page === "calendar" ? (
          <>
            <CalendarCard history={history} now={now} />
            <Adherence history={history} core={core} range={range} now={now} />
          </>
        ) : null}
      </div>
    );
  }

  // First thing on the screen once there's a score; until then the lifts themselves say more.
  const scored = strength.points.length > 0;
  const strengthCard = <StrengthCard strength={strength} range={range} now={now} units={core.profile.units} bodyweightKg={core.profile.bodyweightKg} fromHealth={core.healthWeight !== undefined} />;

  return (
    <div className="stack-lg">
      <header className="page-head">
        <div className="stack">
          <p className="eyebrow accent">Your training</p>
          <h1 className="title">Progress</h1>
        </div>
        {done.length > 0 ? (
          <button type="button" className="icon-btn" aria-label="Share" onClick={() => setSharing(shareCard(history, lift, units, now))}>
            <Icon name="share" />
          </button>
        ) : null}
      </header>
      {sharing ? <ShareSheet card={sharing} onClose={() => setSharing(null)} /> : null}

      <Seg
        label="Time range"
        value={range}
        onChange={setRange}
        options={[
          { value: "4w", label: "4 weeks" },
          { value: "12w", label: "12 weeks" },
          { value: "all", label: "All time" },
        ]}
      />

      <div className="stats">
        <div className="stat"><b className="num">{done.length}</b><span>Sessions</span></div>
        <div className="stat"><b className="num">{minutes}</b><span>Minutes</span></div>
        <div className="stat"><b className="num">{streak}</b><span>Week streak</span></div>
      </div>

      {scored ? strengthCard : null}

      {lift ? (
        <StrengthTrend lifts={lifts} lift={lift} onLift={setLiftId} range={range} now={now} units={units} />
      ) : (
        <Hero
          eyebrow="Strength curve"
          title="Start here"
          below={
            <button type="button" className="btn primary" onClick={props.onToday}>
              Go to Today
              <Icon name="arrowRight" size={19} />
            </button>
          }
        >
          <p className="meta">Finish your first session and your lifts appear here.</p>
        </Hero>
      )}

      {scored ? null : strengthCard}

      <ChallengeCard challenge={monthChallenge(history, core, now)} />

      <TrophyShelf core={core} history={history} onOpen={() => go("trophies")} />

      <NextLook core={core} history={history} />

      <div className="card list">
        <LineButton icon="list" name="Your log" sub="Personal records and every session" onClick={() => go("log")} />
        <LineButton icon="plan" name="Your calendar" sub="Training days and adherence" onClick={() => go("calendar")} />
        <LineButton icon="progress" name="The next 12 weeks" sub="Where your training could take you" onClick={() => go("ahead")} />
        <KnowsLink card />
      </div>

      <ActivityCard core={core} history={history} now={now} />

      <MobilityProgress core={core} now={now} />
    </div>
  );
}

function valueOf(l: LiftSeries, y: number, units: Units): number {
  return l.metric === "e1rm" ? displayLoad(Math.round(y * 10) / 10, units) : y;
}

function StrengthTrend(props: { lifts: LiftSeries[]; lift: LiftSeries; onLift: (id: string) => void; range: Range; now: number; units: Units }): React.ReactElement {
  const { lift, units } = props;
  const pts = inRange(lift.points, props.range, props.now);
  const shown = pts.length > 0 ? pts : lift.points.slice(-1);
  const unit = lift.metric === "e1rm" ? units : "reps";
  const share = change(shown);
  const points = shown.map((p) => ({ x: p.t, y: valueOf(lift, p.y, units), label: `${valueOf(lift, p.y, units)} ${unit} · ${shortDate(p.t)}` }));
  const first = shown[0]!.t;
  const last = shown[shown.length - 1]!.t;
  const xTicks = dateTicks(first, last);
  return (
    <section className="card stack" aria-label="Strength trend">
      <span className="eyebrow accent">{lift.metric === "e1rm" ? `Estimated max · ${units}` : "Best set · reps"}</span>
      <select className="input" aria-label="Lift" value={lift.id} onChange={(e) => props.onLift(e.target.value)}>
        {props.lifts.map((l) => (
          <option key={l.id} value={l.id}>{l.name}</option>
        ))}
      </select>
      <div className="spread">
        <div className="hero-num accent-text">{share === null ? "—" : pct(share)}</div>
        <div className="hero-num num">{points[points.length - 1]!.y} {unit}</div>
      </div>
      <p className="meta small">{share === null ? "One session so far" : `Since ${shortDate(first)}`}</p>
      <TrendChart title={`${lift.name}: ${lift.metric === "e1rm" ? "estimated one-rep max" : "best set"} by session`} points={points} xTicks={xTicks} unit={unit} />
      {points.length > 1 ? <p className="meta small">Tap or drag across the chart to see a session's result.</p> : null}
    </section>
  );
}

function Adherence(props: { history: SessionRecord[]; core: Core; range: Range; now: number }): React.ReactElement | null {
  const schedule = scheduleOf(props.core);
  const weeks = weeklyAdherence(props.history, (t) => daysPerWeekAt(schedule, t), props.now);
  const shown = inRange(weeks, props.range, props.now);
  if (shown.length === 0) return null;
  const done = shown.reduce((n, w) => n + Math.min(w.done, w.planned), 0);
  const planned = shown.reduce((n, w) => n + w.planned, 0);
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2 className="h3">Adherence</h2>
          <p className="meta small">
            {new Set(shown.map((w) => w.planned)).size > 1
              ? "Sessions done out of each week's plan at the time"
              : `Sessions done out of ${shown[0]!.planned} a week`}
          </p>
        </div>
        <span className="hero-num">{Math.round((done / Math.max(1, planned)) * 100)}%</span>
      </div>
      <ShareBars
        title="Share of planned sessions done, by week"
        bars={shown.map((w) => ({
          label: shortDate(w.t),
          value: w.done / w.planned,
          tip: `Week of ${shortDate(w.t)}: ${w.done} of ${w.planned}`,
        }))}
      />
    </section>
  );
}

function Forecast(props: { lift: LiftSeries; core: Core; now: number; units: Units; projection: ReturnType<typeof userProjection> }): React.ReactElement {
  const { lift, units } = props;
  const current = lift.points[lift.points.length - 1]!.y;
  const weeksIn = weeksSince(props.core.startedAt, props.now);
  const band = liftForecast(current, props.projection, weeksIn);
  const v = (kg: number) => displayLoad(Math.round(kg * 10) / 10, units);
  const recent = lift.points.slice(-6).map((p) => ({ x: (p.t - props.now) / WEEK_MS, y: v(p.y), label: `${v(p.y)} ${units} · ${shortDate(p.t)}` }));
  const at = (w: number) => band.find((b) => b.weeksAhead === w)!;
  const lowEnd = Math.round(v(at(8).mid));
  const highEnd = Math.round(v(at(12).mid));
  return (
    <section className="card stack" aria-label="Where this lift could be">
      <span className="eyebrow accent">{lift.name}</span>
      <h2 className="h2 num">{Math.round(v(current))} {units} to {lowEnd === highEnd ? lowEnd : `${lowEnd}–${highEnd}`} {units}</h2>
      <p className="meta small">Now, and in 8 to 12 weeks. A scenario, not a promise: it extends your recent sessions along the typical strength curve for your training and consistency.</p>
      <TrendChart
        title={`${lift.name}: recent estimated one-rep max and the projected range for the next 12 weeks`}
        points={recent}
        band={band.map((b) => ({
          x: b.weeksAhead,
          lo: v(b.lo),
          mid: v(b.mid),
          hi: v(b.hi),
          label: b.weeksAhead === 0 ? `${v(b.mid)} ${units} now` : `${b.weeksAhead} wks: ~${Math.round(v(b.mid))} ${units} (${Math.round(v(b.lo))}–${Math.round(v(b.hi))})`,
        }))}
        xTicks={[
          { x: 0, label: "Now" },
          { x: 4, label: "4 wks" },
          { x: 8, label: "8 wks" },
          { x: 12, label: "12 wks" },
        ]}
        unit={units}
      />
      <p className="meta small">Dashed line: typical result. Shaded: the range for about 8 in 10 people like you.</p>
    </section>
  );
}
