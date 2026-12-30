import React, { useCallback, useEffect, useRef, useState } from "react";
import { HINTS, type HintId } from "../model/hints";
import { loadHints, markHintSeen } from "../platform/hints";

/**
 * A one-time hint for as long as the screen that calls this is open. It counts as seen the first time
 * it's in view, but stays put on this visit until `done`, or until the person leaves.
 */
export function useHint(id: HintId): { open: boolean; done: () => void } {
  const [open, setOpen] = useState(() => {
    const s = loadHints();
    return !s.off && !s.seen.includes(id);
  });
  const done = useCallback(() => setOpen(false), []);
  return { open, done };
}

/** The hint's line, in the page beside what it explains: it never covers, scrolls or takes focus. */
export function Hint(props: { id: HintId }): React.ReactElement {
  const { id } = props;
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    // The bars along the top and bottom cover the page's edges: a hint behind them hasn't been seen.
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        markHintSeen(id);
        seen.disconnect();
      },
      { threshold: 0.9, rootMargin: "-60px 0px -90px 0px" },
    );
    seen.observe(ref.current);
    return () => seen.disconnect();
  }, [id]);
  return <p ref={ref} className="hint">{HINTS[id]}</p>;
}
