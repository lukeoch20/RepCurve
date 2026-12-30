import React, { useEffect, useMemo, useState } from "react";
import { badges } from "../model/gamify";
import { closest, lookStatuses, lookUnlocks, nextLook, routesText, type LookStatus } from "../model/looks";
import type { Core, SessionRecord } from "../model/types";
import { IS_TEST } from "../platform/channel";
import { Icon } from "./common";
import { applyStyle, FAMILIES, keepLooks, keptLooks, loadStyle, saveStyle, versionLike, type LookId, type StyleFamily, type StyleId } from "../platform/style";

/** Where each look stands for this history; looks earned here are kept on the device for good. */
export function useLooks(history: SessionRecord[], core: Pick<Core, "profile" | "startedAt">): Map<LookId, LookStatus> {
  const all = useMemo(() => badges(history, core), [history, core]);
  const statuses = useMemo(() => lookStatuses(all, keptLooks(), IS_TEST), [all]);
  useEffect(() => {
    keepLooks([...statuses.values()].filter((s) => s.openedBy).map((s) => s.id));
  }, [statuses]);
  return statuses;
}

/** A small padlock in the current look's colours. */
export function Lock(): React.ReactElement {
  return <span className="look-lock"><Icon name="lock" size={20} /></span>;
}

/** A look's three main colours. */
export function Swatches(props: { family: StyleFamily }): React.ReactElement {
  return (
    <span className="swatches" aria-hidden="true">
      {props.family.swatches.map((c) => <i key={c} style={{ background: c }} />)}
    </span>
  );
}

/** Puts a look on in the version (light or dark) that matches the one in use now. */
export function tryLook(id: LookId): StyleId {
  const f = FAMILIES.find((x) => x.id === id)!;
  const phoneDark = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const v = versionLike(f, loadStyle(), phoneDark);
  saveStyle(v);
  applyStyle(v);
  return v;
}

/** Progress: the next look to earn and how close it is. */
export function NextLook(props: { history: SessionRecord[]; core: Core }): React.ReactElement | null {
  const statuses = useLooks(props.history, props.core);
  const next = nextLook(statuses);
  if (!next) return null;
  const near = closest(next);
  return (
    <section className="banner info stack next-look" aria-label="Next look">
      <div className="row">
        <Icon name="lock" />
        <span className="h3">Next look: {next.name}</span>
      </div>
      {near && near.badge.progress ? (
        <div className="challenge-bar" role="progressbar" aria-valuemin={0} aria-valuemax={near.badge.progress.need} aria-valuenow={near.badge.progress.have} aria-label={`${near.route.label}: ${near.badge.progress.have} of ${near.badge.progress.need}`}>
          <i style={{ width: `${near.share * 100}%` }} />
        </div>
      ) : null}
      <span className="meta small">Unlocks with: {routesText(next)}.{IS_TEST ? " Every look is open in the test app." : ""}</span>
    </section>
  );
}

/** Finish screen: a look this session opened, with a way to put it on. */
export function LookUnlocked(props: { record: SessionRecord; history: SessionRecord[]; core: Core }): React.ReactElement | null {
  const r = props.record;
  // What was kept before this session, so a look kept here already isn't announced as new.
  const [kept] = useState(keptLooks);
  const looks = useMemo(() => {
    const all = props.history.some((x) => x.id === r.id) ? props.history : [...props.history, r];
    return lookUnlocks(r.id, badges(all, props.core), kept);
  }, [r, props.history, props.core, kept]);
  const [on, setOn] = useState<LookId | null>(null);
  // A look announced here is kept straight away, so a restore or undo later can't lock it again.
  useEffect(() => {
    if (looks.length > 0) keepLooks(looks.map((l) => l.id));
  }, [looks]);
  if (looks.length === 0) return null;
  return (
    <section className="card stack look-unlocked" style={{ gap: 10 }} aria-label="New look">
      {looks.map((l) => (
        <div key={l.id} className="stack" style={{ gap: 10 }}>
          <h2 className="h3">New look unlocked: {l.name}</h2>
          <Swatches family={FAMILIES.find((f) => f.id === l.id)!} />
          {on === l.id ? (
            <p className="meta small" role="status">{l.name} is on. Change it any time in Settings.</p>
          ) : (
            <button
              type="button"
              className="btn"
              style={{ alignSelf: "flex-start" }}
              onClick={() => {
                tryLook(l.id);
                setOn(l.id);
              }}
            >
              Try it
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
