/**
 * The health and safety notice. It sits front and center: on the first screen, right above
 * "Set up my plan", in Settings under Safety notice, and in the support page and store listing, so nobody
 * starts training without having seen it. One wording everywhere, kept here.
 */
import React from "react";
import { Icon } from "./common";

export const DISCLAIMER_TITLE = "Not medical advice";

export const DISCLAIMER_LINES: readonly string[] = [
  "RepCurve gives general fitness guidance only. It can't diagnose or treat anything, and it doesn't know your health.",
  "Check with a doctor before you start, especially if you're pregnant, have a heart or blood pressure condition, an injury, or any other health condition.",
  "Stop right away if you feel sharp pain, chest pain, dizziness or unusual shortness of breath. You train at your own risk.",
];

export function Disclaimer(props: { note?: string; id?: string }): React.ReactElement {
  return (
    <section className="banner info stack disclaimer" aria-labelledby={`${props.id ?? "disclaimer"}-title`} {...(props.id ? { id: props.id } : {})}>
      <b id={`${props.id ?? "disclaimer"}-title`} className="banner-title"><Icon name="alert" /> {DISCLAIMER_TITLE}</b>
      {DISCLAIMER_LINES.map((line) => (
        <p key={line} style={{ margin: 0 }}>{line}</p>
      ))}
      {props.note ? <p className="small" style={{ margin: 0 }}><b>{props.note}</b></p> : null}
    </section>
  );
}
