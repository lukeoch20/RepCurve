import React, { useEffect, useRef, useState } from "react";
import { gentleCardio, type CardioSegment } from "@repcurve/engine";
import { cardioActivity, cardioLabel, clock } from "../model/format";
import { cardioMinutesDone, cardioRemainingMs, elapsedMs } from "../model/session";
import type { ActiveSession, Core } from "../model/types";
import { beep, keepAwake, unlockAudio } from "../platform/device";
import { haptic } from "../platform/haptics";
import { useNow, useStore } from "../store/useAppStore";
import { Fold, Icon, Section, Sheet, Toggle } from "./common";
import { PoseBadge } from "./StartPose";

const INTENT: Record<string, string> = { warmup: "Warm-up", easy: "Easy", steady: "Steady", hard: "Hard", cooldown: "Cool-down" };

export function CardioRunner(props: { core: Core; active: ActiveSession }): React.ReactElement {
  const { core, active } = props;
  const { dispatch } = useStore();
  const c = active.cardio!;
  const plan = active.plan.cardio!;
  const running = c.started && !c.finished && active.pausedAt === null;
  const now = useNow(true, 250);
  const [finishOpen, setFinishOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const lastSegment = useRef(c.segmentIndex);

  useEffect(() => {
    if (!core.settings.keepAwake) return;
    keepAwake(true);
    return () => keepAwake(false);
  }, [core.settings.keepAwake]);

  // Advance segments as their time runs out.
  useEffect(() => {
    if (running && c.segmentEndsAt !== null && now >= c.segmentEndsAt) dispatch({ type: "cardioTick", now });
  }, [now, running, c.segmentEndsAt, dispatch]);

  useEffect(() => {
    if (c.segmentIndex !== lastSegment.current || c.finished) {
      lastSegment.current = c.segmentIndex;
      if (core.settings.sound) beep(c.finished ? "go" : "segment");
      if (core.settings.haptics && c.segmentIndex > 0) haptic("rest");
    }
    if (c.finished) setFinishOpen(true);
  }, [c.segmentIndex, c.finished, core.settings.sound]);

  const seg = plan.segments[c.segmentIndex]!;
  const remaining = cardioRemainingMs(active, now);

  const ending = discardOpen ? (
    <Sheet title="End this session?" onClose={() => setDiscardOpen(false)}>
      <p className="prose meta">{c.started ? "Log it and the minutes you've done count. Discard it and nothing is saved." : "Nothing is done yet. You can come back to it later, or set it aside."}</p>
      {c.started ? (
        <button type="button" className="btn primary big" onClick={() => { setDiscardOpen(false); setFinishOpen(true); }}>
          Finish and log
          <Icon name="check" size={19} />
        </button>
      ) : null}
      <button type="button" className="btn big" onClick={() => setDiscardOpen(false)}>Keep going</button>
      <button type="button" className="btn danger big" onClick={() => dispatch({ type: "discard" })}>Discard this session</button>
    </Sheet>
  ) : null;

  return (
    <main className="app has-dock stack-lg" onPointerDown={unlockAudio}>
      <div className="runner-head">
        <div className="runner-row">
          <div className="row">
            {c.started && !c.finished ? (
              <button type="button" className="icon-btn" aria-label={active.pausedAt ? "Resume the clock" : "Pause the clock"} onClick={() => dispatch({ type: active.pausedAt ? "resume" : "pause", now: Date.now() })}>
                <Icon name={active.pausedAt ? "play" : "pause"} size={19} />
              </button>
            ) : null}
            <div className="runner-clock" aria-label="Elapsed time">{clock(elapsedMs(active, now))}</div>
          </div>
          <p className="eyebrow">{active.plan.name}</p>
          <button type="button" className="link" onClick={() => setDiscardOpen(true)}>
            End
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="spread meta small num" style={{ marginTop: 8 }}>
          <span>{plan.totalMinutes} min planned</span>
          <span>Part {c.segmentIndex + 1} of {plan.segments.length}</span>
        </div>
        <div className="progress-track" aria-hidden="true">
          <div className="progress-fill" style={{ width: `${((c.finished ? plan.segments.length : c.segmentIndex) / plan.segments.length) * 100}%` }} />
        </div>
      </div>

      <header className="stack">
        <p className="eyebrow accent">{cardioLabel(plan)} / effort {effortText(seg)}</p>
        <div className="spread">
          <h1 className="title">{c.finished ? "All done" : INTENT[seg.intent]}</h1>
          <PoseBadge id={cardioActivity(plan)} />
        </div>
      </header>

      <section className="timer big" aria-label="Segment timer">
        <div className="t" role="timer">{c.finished ? "Done" : clock(remaining)}</div>
        <p className="eyebrow">{running ? "Remaining" : c.finished ? "Finished" : c.started ? "Paused" : "Ready"}</p>
      </section>
      <p className="meta">{seg.note ?? effortWords(seg.effort)}</p>
      {c.finished ? null : (
        <Fold title="Effort guide">
          <p style={{ margin: 0 }}><b>1–3 Easy.</b> You can chat comfortably.</p>
          <p style={{ margin: 0 }}><b>4–6 Steady.</b> You can speak in short sentences.</p>
          <p style={{ margin: 0 }}><b>7–10 Hard.</b> You can say a few words at a time.</p>
        </Fold>
      )}

      {c.started && !c.finished ? (
        <div className="grid-2">
          <button type="button" className="btn" onClick={() => dispatch({ type: active.pausedAt ? "resume" : "pause", now: Date.now() })}>
            <Icon name={active.pausedAt ? "play" : "pause"} size={19} />
            {active.pausedAt ? "Resume" : "Pause"}
          </button>
          <button type="button" className="btn primary" onClick={() => dispatch({ type: "cardioNext", now: Date.now() })}>
            <Icon name="next" size={19} />
            Next part
          </button>
        </div>
      ) : null}

      <Section title={`${plan.totalMinutes}-minute plan`}>
        <section className="segments card list" aria-label="Plan">
          {plan.segments.map((s, i) => (
            <div key={i} className={`segment${i === c.segmentIndex && !c.finished ? " now" : ""}${i < c.segmentIndex || c.finished ? " past" : ""}${s.intent === "hard" ? " hard" : ""}`}>
              <span>
                <b>{INTENT[s.intent]}</b>
                <span className="meta small" style={{ display: "block" }}>{s.note ? `${s.note} · ` : ""}effort {effortText(s)}</span>
              </span>
              <span className="e num">{s.minutes} min</span>
            </div>
          ))}
        </section>
      </Section>

      <div className="dock">
        {!c.started ? (
          <>
            <button type="button" className="btn primary" onClick={() => { unlockAudio(); dispatch({ type: "cardioStart", now: Date.now() }); }}>
              Start
              <Icon name="play" size={19} />
            </button>
            <button type="button" className="btn" onClick={() => setFinishOpen(true)}>Finish early</button>
          </>
        ) : (
          <button type="button" className={`btn${c.finished ? " primary" : ""}`} onClick={() => setFinishOpen(true)}>
            {c.finished ? "Log it" : "Finish early"}
            <Icon name="check" size={19} />
          </button>
        )}
      </div>

      {ending}
      {finishOpen ? <CardioFinish haptics={core.settings.haptics} gentle={gentleCardio(core.profile)} active={active} now={now} onClose={() => setFinishOpen(false)} /> : null}
    </main>
  );
}

/** "4/10", or "4–5/10" where there's a ceiling to stay under. */
function effortText(s: CardioSegment): string {
  return s.maxEffort && s.maxEffort > s.effort ? `${s.effort}–${s.maxEffort}/10` : `${s.effort}/10`;
}

function effortWords(effort: number): string {
  if (effort <= 3) return "Easy: you could chat the whole time.";
  if (effort <= 6) return "Steady: you can talk in short sentences.";
  return "Hard: a few words at a time.";
}

function CardioFinish(props: { active: ActiveSession; now: number; haptics: boolean; gentle: boolean; onClose: () => void }): React.ReactElement {
  const { dispatch } = useStore();
  // Starts at what was planned for someone building up slowly.
  const [effort, setEffort] = useState(props.gentle ? Math.max(...props.active.plan.cardio!.segments.map((s) => s.effort)) : 6);
  const [symptoms, setSymptoms] = useState(false);
  const [notes, setNotes] = useState("");
  const minutes = cardioMinutesDone(props.active, props.now);
  return (
    <Sheet title="Log your cardio" onClose={props.onClose}>
      <p className="eyebrow accent num">{minutes} minutes done</p>
      <div className="field">
        <span className="label">How hard was it overall? ({effort}/10)</span>
        <div className="grid-5" role="group" aria-label="Overall effort">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
            <button key={n} type="button" className="chip" aria-pressed={effort === n} onClick={() => setEffort(n)}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="cardio-notes">Speed, incline, anything to remember</label>
        <input id="cardio-notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="3.4 mph, 8% incline" />
      </div>
      {props.gentle ? (
        <Toggle id="cardio-symptoms" label="Something felt wrong" hint="Chest pain or pressure, faintness, dizziness, or much more breathless than expected" checked={symptoms} onChange={setSymptoms} />
      ) : null}
      {symptoms ? (
        <div className="banner stop" role="status">
          <b>Stop here for now</b>
          Get medical help right away for chest pain, fainting or trouble breathing that doesn't settle. Talk to a doctor before your next workout, even if it passed.
        </div>
      ) : null}
      <div className="dock">
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            if (props.haptics) haptic("session");
            dispatch({ type: "finish", now: Date.now(), cardio: { minutes, effort, notes, ...(props.gentle ? { symptoms } : {}) } });
          }}
        >
          Save
          <Icon name="check" size={19} />
        </button>
      </div>
    </Sheet>
  );
}
