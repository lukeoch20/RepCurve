import React from "react";
import { Fold } from "./common";

/** Paragraphs shown up front: what the week is, how the days split, and whether the volume is enough. */
const SUMMARY = 3;

/** The engine's account of a plan: the summary first, the rest behind "How this plan works". */
export function PlanExplanation(props: { lines: string[] }): React.ReactElement {
  const rest = props.lines.slice(SUMMARY);
  return (
    <div className="stack">
      <div className="banner info">
        {props.lines.slice(0, SUMMARY).map((p, k) => (
          <p key={k} className="prose">{p}</p>
        ))}
      </div>
      {rest.length > 0 ? (
        <Fold title="How this plan works">
          {rest.map((p, k) => (
            <p key={k} className="prose">{p}</p>
          ))}
        </Fold>
      ) : null}
    </div>
  );
}
