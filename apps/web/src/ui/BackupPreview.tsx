import React from "react";
import type { BackupPreview } from "../model/backup";

/** The details of a backup before restoring it, and what it would replace here. */
export function BackupPreviewList(props: { preview: BackupPreview }): React.ReactElement {
  const p = props.preview;
  return (
    <>
      <ul className="small" style={{ margin: "6px 0 0", paddingLeft: 18 }}>
        {p.lines.map((l) => <li key={l}>{l}</li>)}
      </ul>
      {p.same ? <p className="small" style={{ margin: "6px 0 0" }}>This is the same as what's here now, so restoring changes nothing.</p> : null}
      {!p.same && p.onlyHere > 0 ? (
        <p className="small" style={{ margin: "6px 0 0" }}>
          <b>{p.onlyHere} session{p.onlyHere === 1 ? "" : "s"} here {p.onlyHere === 1 ? "isn't" : "aren't"} in this backup</b> and would be replaced. It's probably older than what you have. Undo restore brings them back.
        </p>
      ) : null}
    </>
  );
}
