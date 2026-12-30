import React from "react";

// One drawing per exercise, mobility drill and cardio activity, named by its id in the library.
// Vite puts each in every build: the web app (cached for offline use), the iPhone app and the single page.
const POSES = import.meta.glob<string>("./start-poses/*.svg", { query: "?url", import: "default", eager: true });

/** The drawing of how an exercise, drill or cardio activity starts, or null when there's none (retired exercises). */
export const poseFor = (id: string): string | null => POSES[`./start-poses/${id}.svg`] ?? null;

// Decorative both times: the name beside it and the set-up text say the same in words.
const Drawing = (props: { src: string }): React.ReactElement => <img className="art" src={props.src} alt="" width={120} height={80} decoding="async" />;

/** The small drawing beside the name of what's being done now. */
export function PoseBadge(props: { id: string }): React.ReactElement | null {
  const src = poseFor(props.id);
  return src ? <span className="now-art"><Drawing src={src} /></span> : null;
}

/** The large drawing at the top of a how-to. */
export function PosePanel(props: { id: string }): React.ReactElement | null {
  const src = poseFor(props.id);
  return src ? <div className="illustration"><Drawing src={src} /></div> : null;
}
