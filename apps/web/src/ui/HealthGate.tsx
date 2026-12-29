import React, { useState } from "react";
import type { Injury } from "@repcurve/shared";
import { holdReason } from "../model/health";
import type { Core, HealthAnswers } from "../model/types";
import { cloudConfig } from "../platform/cloudConfig";
import { useStore } from "../store/useAppStore";
import { ChipGrid, Choice, Icon } from "./common";

const accounts = cloudConfig() !== null;
const QUESTIONS: { key: keyof HealthAnswers; text: string; label: string }[] = [
  { key: "condition", label: "Health condition", text: "Has a doctor told you that you have a heart, kidney or metabolic condition, such as diabetes?" },
  { key: "symptoms", label: "Symptoms", text: "Do you get chest pain, dizziness, fainting or unusual breathlessness, at rest or when active?" },
  { key: "limited", label: "Doctor's limits", text: "Has a doctor told you to limit exercise, or to exercise only with supervision?" },
];

/** Three questions before the first session, for people starting out at 65 or over. */
export function HealthQuestions(): React.ReactElement {
  const { dispatch } = useStore();
  const [a, setA] = useState<Partial<HealthAnswers>>({});
  const done = QUESTIONS.every((q) => a[q.key] !== undefined);
  return (
    <section className="stack-lg" aria-labelledby="health-q">
      <div className="stack">
        <p className="eyebrow accent">Health check</p>
        <h2 className="h2" id="health-q">Three questions before you start</h2>
      </div>
      <p className="meta">A yes means a quick check with your doctor first. {accounts ? "Your answers are kept in the app on this device, not in your account, so you may be asked again after a reinstall." : "Your answers stay with your training data and go nowhere else."}</p>
      {QUESTIONS.map((q) => (
        <div key={q.key} className="card stack">
          <span style={{ fontWeight: 700 }}>{q.text}</span>
          <ChipGrid
            cols={2}
            label={q.label}
            value={a[q.key] === undefined ? undefined : a[q.key] ? "yes" : "no"}
            onChange={(v) => setA((x) => ({ ...x, [q.key]: v === "yes" }))}
            options={[{ value: "no", label: "No" }, { value: "yes", label: "Yes" }]}
          />
        </div>
      ))}
      <button type="button" className="btn primary" disabled={!done} onClick={() => dispatch({ type: "health", answers: a as HealthAnswers, now: Date.now() })}>
        Save my answers
        <Icon name="check" size={19} />
      </button>
      <button type="button" className="btn ghost" onClick={() => dispatch({ type: "health", answers: null, now: Date.now() })}>
        Not now
      </button>
      <p className="meta small">If you leave this for later, you can do strength and steady cardio. Harder minutes wait until you've answered.</p>
    </section>
  );
}

const AREAS: [Injury, string][] = [["knee", "Knees"], ["low_back", "Lower back"], ["shoulder", "Shoulders"], ["wrist", "Wrists"]];

/** What kept someone away for two weeks or more, asked before the first session back. */
export function AwayQuestion(): React.ReactElement {
  const { dispatch } = useStore();
  const [medical, setMedical] = useState(false);
  const [areas, setAreas] = useState<Injury[]>([]);
  const answer = (cleared: boolean) => dispatch({ type: "away", answer: { reason: "medical", cleared }, areas, now: Date.now() });
  return (
    <section className="card stack" aria-labelledby="away-q">
      <h2 className="h2" id="away-q">What kept you away?</h2>
      <Choice
        label="What kept you away"
        value={medical ? "medical" : undefined}
        onChange={(v) => (v === "medical" ? setMedical(true) : dispatch({ type: "away", answer: { reason: "busy" }, areas: [], now: Date.now() }))}
        options={[
          { value: "busy", label: "Life got busy", hint: "Work, travel, or a rest" },
          { value: "medical", label: "Illness, injury or surgery", hint: "Or an arm or leg kept still" },
        ]}
      />
      {medical ? (
        <>
          <div className="field">
            <span className="label">Was one of these affected?</span>
            <div className="grid-2 checks" role="group" aria-label="Areas affected">
              {AREAS.map(([k, label]) => (
                <button key={k} type="button" className="chip" aria-pressed={areas.includes(k)} onClick={() => setAreas((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]))}>
                  {label}
                </button>
              ))}
            </div>
            <span className="meta small">Exercises that tend to bother these are left out. You can change that later in Settings.</span>
          </div>
          <div className="field">
            <span className="label">Has a doctor or physical therapist cleared you to exercise?</span>
            <div className="row-wrap">
              <button type="button" className="btn" onClick={() => answer(true)}>Yes, I'm cleared</button>
              <button type="button" className="btn" onClick={() => answer(false)}>Not yet</button>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}

/** Training is waiting for a doctor's go-ahead. */
export function OnHold(props: { core: Core }): React.ReactElement | null {
  const { dispatch } = useStore();
  const [sure, setSure] = useState(false);
  const hold = holdReason(props.core);
  if (!hold) return null;
  return (
    <section className="card stack" aria-labelledby="hold">
      <h2 className="h2" id="hold">{hold === "away" ? "Your plan is waiting for you" : "Check with your doctor first"}</h2>
      {hold === "symptoms" ? (
        <div className="banner stop">
          <b>Happening now?</b>
          If you have chest pain, faintness or trouble breathing right now, call your local emergency number.
        </div>
      ) : null}
      <p className="meta">
        {hold === "away"
          ? "Come back once a doctor or physical therapist says you can exercise. Nothing is lost: you'll start lighter, with fewer sets."
          : "Ask whether strength training and light cardio are right for you. Your plan is ready and waits until you've had that chat."}
      </p>
      {sure ? (
        <div className="stack">
          <p className="meta small">Has a doctor{hold === "away" ? " or physical therapist" : ""} said you can start?</p>
          <div className="row-wrap">
            <button type="button" className="btn primary" onClick={() => dispatch({ type: "cleared", now: Date.now() })}>Yes, they have</button>
            <button type="button" className="btn" onClick={() => setSure(false)}>Not yet</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn" onClick={() => setSure(true)}>I've been cleared</button>
      )}
      {hold !== "away" ? (
        <button type="button" className="btn ghost" onClick={() => dispatch({ type: "healthAgain" })}>Change my answers</button>
      ) : null}
    </section>
  );
}
