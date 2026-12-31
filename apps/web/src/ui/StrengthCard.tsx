import React, { useState } from "react";
import { kgToLb, lbToKg, type Units } from "@repcurve/shared";
import { change, inRange, type Range } from "../model/progress";
import type { Strength } from "../model/strength";
import { MAX_WEIGHT_KG, MIN_WEIGHT_KG } from "../model/weightLog";
import { TrendChart } from "./charts";
import { Fold, Sheet } from "./common";
import { useStore } from "../store/useAppStore";
import { dateTicks, pct, shortDate } from "./dates";

const shownWeight = (kg: number, units: Units) => Math.round((units === "lb" ? kgToLb(kg) : kg) * 10) / 10;

/** Every main lift in one number over time, for the person's body weight. */
export function StrengthCard(props: { strength: Strength; range: Range; now: number; units: Units; bodyweightKg: number; fromHealth: boolean }): React.ReactElement | null {
  const { strength, units, bodyweightKg } = props;
  const [weighing, setWeighing] = useState(false);
  if (strength.points.length === 0 && !strength.waiting) return null;
  const inside = inRange(strength.points, props.range, props.now);
  const shown = inside.length > 0 ? inside : strength.points.slice(-1);
  const first = shown[0];
  const last = shown[shown.length - 1];
  const share = change(shown.map((p) => ({ y: p.score })));
  const lifts = change(shown.map((p) => ({ y: p.lifts })));
  const weightMoved = first && last ? last.bodyweightKg / first.bodyweightKg - 1 : 0;
  return (
    <section className="card stack" aria-label="Overall strength">
      <span className="eyebrow accent">Overall strength</span>
      {first && last ? (
        <>
          <div className="spread">
            <div className="hero-num accent-text">{share === null ? "—" : pct(share)}</div>
            <div className="hero-num num">{Math.round(last.score)}</div>
          </div>
          <p className="meta small">
            {share === null ? "Your main lifts in one number, for your body weight. 100 is where you started." : `Since ${shortDate(first.t)}, for your body weight. 100 is where you started.`}
          </p>
          <TrendChart
            title="Overall strength score by session"
            points={shown.map((p) => ({ x: p.t, y: Math.round(p.score * 10) / 10, label: `${Math.round(p.score)} · ${shortDate(p.t)}` }))}
            xTicks={dateTicks(first.t, last.t)}
          />
          {lifts !== null && Math.abs(weightMoved) >= 0.005 ? (
            <p className="meta small">Your lifts alone: {pct(lifts)}. Your body weight: {pct(weightMoved)}.</p>
          ) : null}
        </>
      ) : (
        <p className="meta">Your main lifts in one number. It starts after two sessions of a main lift with 2 or fewer reps left, answered after the set.</p>
      )}
      <div className="spread">
        <span className="meta small">Body weight: <b className="num">{shownWeight(bodyweightKg, units)} {units}</b></span>
        <button type="button" className="link" aria-label="Update body weight" onClick={() => setWeighing(true)}>Update</button>
      </div>
      <Fold title="How is this worked out?">
        <p className="meta small">Each squat, hinge, press, row and pull-down is compared with your own earlier sessions, using the weight, reps and reps in reserve. The changes are averaged, with each type of movement counting the same.</p>
        <p className="meta small">Weights lifted are then compared with your body weight, so holding your lifts while losing weight raises the score. Push-ups and other bodyweight moves count by reps.</p>
        <p className="meta small">A lift counts from its second session with 2 or fewer reps left, so a new exercise, or working up from a light first weight, doesn't move the score. Curls, raises, core and band work are left out, and so are planned lighter sessions.</p>
      </Fold>
      {weighing ? <WeightSheet kg={bodyweightKg} units={units} fromHealth={props.fromHealth} onClose={() => setWeighing(false)} /> : null}
    </section>
  );
}

function WeightSheet(props: { kg: number; units: Units; fromHealth: boolean; onClose: () => void }): React.ReactElement {
  const { units } = props;
  const { dispatch } = useStore();
  const was = String(shownWeight(props.kg, units));
  const [text, setText] = useState(was);
  const [problem, setProblem] = useState<string | null>(null);
  const save = () => {
    // Unchanged, or the same number shown rounded.
    if (text.trim() === was) return props.onClose();
    const typed = text.trim() === "" ? NaN : Number(text.trim().replace(",", "."));
    const kg = units === "lb" ? lbToKg(typed) : typed;
    // The same limits as setup, in the person's units.
    const [min, max] = units === "lb" ? [60, 700] : [MIN_WEIGHT_KG, MAX_WEIGHT_KG];
    if (!(typed >= min && typed <= max)) return setProblem(`Enter a weight from ${min} to ${max} ${units}.`);
    dispatch({ type: "bodyweight", kg, now: Date.now() });
    props.onClose();
  };
  return (
    <Sheet title="Body weight" onClose={props.onClose}>
      <form className="stack" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label htmlFor="body-weight">Weight today ({units})</label>
        <input id="body-weight" className="input" inputMode="decimal" autoComplete="off" value={text} aria-invalid={problem !== null} aria-describedby={problem ? "body-weight-problem" : undefined} onChange={(e) => { setText(e.target.value); setProblem(null); }} />
        {problem ? <p className="meta small" id="body-weight-problem" role="alert">{problem}</p> : null}
        {props.fromHealth ? <p className="meta small">Your weight is from Apple Health now. Typing one here uses yours instead.</p> : null}
        <button type="submit" className="btn primary">Save</button>
      </form>
    </Sheet>
  );
}
