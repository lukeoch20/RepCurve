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

/** A change in words: "improved 22%", "decreased 5%", "held steady". */
function moved(share: number, up: string): string {
  const n = Math.round(Math.abs(share) * 100);
  return n === 0 ? "held steady" : `${share > 0 ? up : "decreased"} ${n}%`;
}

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
          <div className="stack-xs">
            <div className="hero-num accent-text">{share === null ? Math.round(last.score) : pct(share)}</div>
            <p className="meta small">{share !== null ? `Since ${shortDate(first.t)}` : strength.points.length === 1 ? "Your starting score" : `Your score on ${shortDate(last.t)}`}</p>
          </div>
          <p className="meta">Tracks your strength relative to your body weight.</p>
          <TrendChart
            title="Overall strength score by session"
            points={shown.map((p) => ({ x: p.t, y: Math.round(p.score * 10) / 10, label: `${Math.round(p.score)} · ${shortDate(p.t)}` }))}
            xTicks={dateTicks(first.t, last.t)}
          />
          {lifts !== null && Math.abs(weightMoved) >= 0.005 ? (
            <p className="meta">Your lifts {moved(lifts, "improved")} while your body weight {moved(weightMoved, "increased")}.</p>
          ) : null}
        </>
      ) : (
        <p className="meta">Your main lifts in one number. It starts after two sessions of a main lift with 2 or fewer reps left, answered after the set.</p>
      )}
      <div className="row-inline">
        <span className="meta small">Body weight <b className="num">{shownWeight(bodyweightKg, units)} {units}</b> ·</span>
        <button type="button" className="link" aria-label="Update body weight" onClick={() => setWeighing(true)}>Update</button>
      </div>
      <Fold title="How your score works">
        <p className="meta small">Your score starts at 100, so 126 means you're 26% stronger for your body weight than when you started. The chart shows your score.</p>
        <p className="meta small">RepCurve tracks your progress across six movement types: squats, hinges, presses, overhead presses, rows and pull-ups. Each contributes equally to your score.</p>
        <p className="meta small">For each exercise, we compare your performance over time using the weight lifted, reps completed and how many more reps you could have done. We use the better of your last two sessions to minimize the impact of an off day.</p>
        <p className="meta small">Your score also accounts for changes in body weight. Maintaining your strength while losing weight improves your score. Bodyweight exercises like push-ups are measured by reps.</p>
      </Fold>
      <Fold title="Which exercises and sets count?">
        <ul className="plain-list meta small">
          <li><b>Effort.</b> Sets with 0–2 reps in reserve can raise or lower your score. Easier sets and sets without an effort rating can only raise it.</li>
          <li><b>New exercises.</b> An exercise starts counting after two qualifying sessions, or five if you already train that movement type. This keeps exercise swaps from skewing your score.</li>
          <li><b>Exclusions.</b> Curls, raises, core exercises, resistance bands, assisted pull-ups and planned lighter sessions are excluded.</li>
          <li><b>Equipment changes.</b> Switching machines can affect your score because resistance varies between machines.</li>
        </ul>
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
        {props.fromHealth ? <p className="meta small">Your weight is from Apple Health now. Typing one here uses yours instead, and earlier ones from Health no longer count toward the score.</p> : null}
        <button type="submit" className="btn primary">Save</button>
      </form>
    </Sheet>
  );
}
