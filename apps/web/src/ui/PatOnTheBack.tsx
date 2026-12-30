import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { Cheer } from "../model/cheer";
import { Burst, Icon } from "./common";
import { useFocusTrap } from "./focusTrap";

/** How long a pat on the back stays up before getting out of the way, ms. The last one stays. */
export const PAT_MS = 6000;

/**
 * A pat on the back when an exercise is done: a cheer, something fun and, on some, an extra
 * line (model/afterSet.ts). Tap anywhere, Escape or "Keep going" to close; it also steps aside on its own after a few
 * seconds, so the rest of the workout isn't held up. After the last exercise it waits, with a
 * way to finish.
 */
export function PatOnTheBack(props: { cheer: Cheer; onClose: () => void; onFinish: () => void }): React.ReactElement {
  const { cheer } = props;
  const card = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  useFocusTrap(card, { onEscape: props.onClose, initialFocus: primary, contentKey: cheer.headline + cheer.line });

  const onClose = useRef(props.onClose);
  onClose.current = props.onClose;
  useEffect(() => {
    if (cheer.lastOne) return;
    const t = window.setTimeout(() => onClose.current(), PAT_MS);
    return () => window.clearTimeout(t);
  }, [cheer]);

  return createPortal(
    <div className="scrim pat-scrim" onClick={props.onClose}>
      <div
        ref={card}
        tabIndex={-1}
        className={`sheet pat pat-${cheer.kind}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pat-title"
        aria-describedby="pat-line"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-top">
          <p className="h2">{cheer.lastOne ? "That's the last one" : "Exercise complete"}</p>
        </div>
        <div className="poster">
          <div className="pat-confetti" aria-hidden="true">
            {Array.from({ length: 14 }, (_, i) => (
              <i key={i} style={{ "--i": i } as React.CSSProperties} />
            ))}
          </div>
          <Burst />
          <h2 id="pat-title" className="h2 pat-title">{cheer.headline}</h2>
          <p id="pat-line" className="pat-line">{cheer.line}</p>
          {cheer.stat ? <p className="pat-stat num">{cheer.stat}</p> : null}
        </div>
        <div className="dock pair">
          {cheer.lastOne ? (
            <>
              <button type="button" className="btn" onClick={props.onClose}>
                Not yet
              </button>
              <button ref={primary} type="button" className="btn primary" onClick={props.onFinish}>
                Finish workout
                <Icon name="check" size={19} />
              </button>
            </>
          ) : (
            <button ref={primary} type="button" className="btn primary" onClick={props.onClose}>
              Keep going
              <Icon name="arrowRight" size={19} />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
