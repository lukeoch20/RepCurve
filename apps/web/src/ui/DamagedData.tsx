import React, { useState } from "react";
import { saveTextFile } from "../platform/download";
import { useStore } from "../store/useAppStore";
import { TopBar } from "./common";
import { RestoreBackup } from "./Onboarding";

/**
 * The saved setup is on the device but can't be read. Shown instead of first-time setup, which
 * would look like the app had forgotten the person and would replace their training state.
 */
export function DamagedData(props: { text: string | null; onSetUpAgain: () => void }): React.ReactElement {
  const { data } = useStore();
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [copyText, setCopyText] = useState<string | null>(null);
  const done = data.history.filter((r) => !r.skipped).length;
  const workouts = `${done} finished workout${done === 1 ? "" : "s"}`;

  const save = async () => {
    const text = JSON.stringify({ format: "repcurve-damaged", savedAt: new Date().toISOString(), core: props.text, history: data.history }, null, 1);
    const r = await saveTextFile(`repcurve-damaged-${new Date().toISOString().slice(0, 10)}.json`, text);
    if (r === "saved") setMessage("Copy saved.");
    else if (r === "failed") setCopyText(text);
  };

  return (
    <main className="app stack-lg">
      <TopBar />
      <header className="stack" role="alert">
        <p className="eyebrow">Your data needs attention</p>
        <h1 className="title">RepCurve can't read your saved plan</h1>
        <p className="meta">
          Your setup and working weights are on this device, but the file is damaged or won't open. Nothing has been deleted.
          {done > 0 ? ` Your ${workouts} can still be read.` : ""}
        </p>
      </header>
      <div className="stack">
        <button type="button" className="btn primary" onClick={() => window.location.reload()}>Try again</button>
        <button type="button" className="btn" onClick={() => void save()}>Save a copy of what's left</button>
        {message ? <div className="banner info" role="status">{message}</div> : null}
        {copyText !== null ? (
          <div className="field">
            <label htmlFor="damaged-copy">Copy this somewhere safe</label>
            <textarea id="damaged-copy" className="input" readOnly value={copyText} onFocus={(e) => e.currentTarget.select()} />
          </div>
        ) : null}
      </div>
      <RestoreBackup intro="If you have a backup, restoring it brings back your plan and weights as they were then." />
      <div className="stack">
        {confirm ? (
          <div className="banner stop">
            <b>Set up a new plan?</b>
            Your working weights start again from your answers.{done > 0 ? ` Your ${workouts} stay in your history.` : ""}
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn" onClick={() => setConfirm(false)}>Cancel</button>
              <button type="button" className="btn danger solid" onClick={props.onSetUpAgain}>Set up again</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn danger" onClick={() => setConfirm(true)}>Set up again</button>
        )}
      </div>
    </main>
  );
}
