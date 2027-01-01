import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { haptic } from "../platform/haptics";
import { useStore } from "../store/useAppStore";
import { Sheet } from "./common";

/** One column of a picker: whole numbers from `min` to `max`. */
export interface WheelColumn {
  /** What the column is, for screen readers, e.g. "Feet". */
  label: string;
  min: number;
  max: number;
  /** Shown after each number, e.g. "lb". */
  unit?: string;
}

const clamp = (n: number, c: WheelColumn): number => Math.min(c.max, Math.max(c.min, Math.round(n)));
const textOf = (n: number, c: WheelColumn): string => (c.unit ? `${n} ${c.unit}` : String(n));

/** Rows showing above and below the one picked. */
const AROUND = 2;
/** Digits typed within this long of each other are one number. */
const TYPING_MS = 1200;

/**
 * A field that opens a wheel to swipe up or down, instead of a keyboard. Nothing is chosen until
 * Done: closing it leaves the field as it was.
 */
export function PickerField(props: {
  id: string;
  label: string;
  columns: WheelColumn[];
  /** The numbers chosen, one per column, or null while there's nothing yet. */
  value: number[] | null;
  /** Where the wheels start while there's nothing yet. */
  start: number[];
  note?: string;
  onDone: (value: number[]) => void;
}): React.ReactElement {
  const { id, label, columns, value } = props;
  const [open, setOpen] = useState(false);
  return (
    <div className="field">
      <span className="label" id={`${id}-label`}>{label}</span>
      <button type="button" id={id} className={`input pick${value ? " num" : " empty"}`} aria-haspopup="dialog" aria-labelledby={`${id}-label ${id}`} onClick={() => setOpen(true)}>
        {value ? value.map((n, i) => textOf(n, columns[i]!)).join(" ") : "Choose"}
      </button>
      {open ? (
        <PickerSheet
          label={label}
          columns={columns}
          start={value ?? props.start}
          {...(props.note ? { note: props.note } : {})}
          onClose={() => setOpen(false)}
          onDone={(v) => {
            props.onDone(v);
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function PickerSheet(props: { label: string; columns: WheelColumn[]; start: number[]; note?: string; onClose: () => void; onDone: (value: number[]) => void }): React.ReactElement {
  const { columns } = props;
  const [value, setValue] = useState(() => columns.map((c, i) => clamp(props.start[i]!, c)));
  const first = useRef<HTMLDivElement>(null);
  return (
    <Sheet title={props.label} onClose={props.onClose} initialFocus={first}>
      <div className="wheels">
        {columns.map((c, i) => (
          <Wheel key={c.label} column={c} value={value[i]!} {...(i === 0 ? { focusRef: first } : {})} onChange={(n) => setValue((v) => v.map((x, j) => (j === i ? n : x)))} />
        ))}
      </div>
      {props.note ? <p className="meta small">{props.note}</p> : null}
      <button type="button" className="btn primary" onClick={() => props.onDone(value)}>Done</button>
    </Sheet>
  );
}

/**
 * A column of numbers that scrolls under a fixed band and settles on a row. The scrolling is the
 * browser's own, so a flick runs on as it does anywhere else on the phone. Arrow keys, typed digits
 * and a tap on a row work too.
 */
function Wheel(props: { column: WheelColumn; value: number; onChange: (n: number) => void; focusRef?: React.RefObject<HTMLDivElement> }): React.ReactElement {
  const { column: c, value } = props;
  const buzz = useStore().data.core?.settings.haptics ?? true;
  const own = useRef<HTMLDivElement>(null);
  const roll = props.focusRef ?? own;
  const shown = useRef(value);
  const typed = useRef({ text: "", at: 0 });
  const count = c.max - c.min + 1;
  // Measured, not assumed: rows grow with the phone's text size.
  const rowHeight = () => (roll.current ? roll.current.scrollHeight / (count + 2 * AROUND) : 0);

  const show = (n: number) => {
    const to = clamp(n, c);
    if (roll.current) roll.current.scrollTop = (to - c.min) * rowHeight();
    if (to === shown.current) return;
    shown.current = to;
    props.onChange(to);
  };
  useLayoutEffect(() => show(value), []);

  const onScroll = () => {
    const h = rowHeight();
    if (!roll.current || !(h > 0)) return;
    const n = clamp(c.min + roll.current.scrollTop / h, c);
    if (n === shown.current) return;
    shown.current = n;
    if (buzz) haptic("tick");
    props.onChange(n);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const steps: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };
    if (e.key in steps) show(shown.current + steps[e.key]!);
    else if (e.key === "Home") show(c.min);
    else if (e.key === "End") show(c.max);
    else if (/^\d$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const now = Date.now();
      const text = (now - typed.current.at < TYPING_MS ? typed.current.text : "") + e.key;
      typed.current = { text, at: now };
      // Half a number ("18" on the way to 185) waits for the rest.
      if (Number(text) >= c.min && Number(text) <= c.max) show(Number(text));
    } else return;
    e.preventDefault();
  };

  // Hundreds of rows that never change while the wheel turns.
  const rows = useMemo(
    () => Array.from({ length: count }, (_, i) => <div key={i} className="wheel-row" data-n={c.min + i}>{textOf(c.min + i, c)}</div>),
    [count, c.min, c.unit],
  );
  const blanks = Array.from({ length: AROUND }, (_, i) => <div key={i} className="wheel-row blank">&nbsp;</div>);

  return (
    <div className="wheel">
      <div className="wheel-size" aria-hidden="true">{Array.from({ length: 2 * AROUND + 1 }, (_, i) => <div key={i} className="wheel-row">{textOf(c.max, c)}</div>)}</div>
      <div className="wheel-band" aria-hidden="true" />
      <div
        ref={roll}
        className="wheel-roll num"
        role="spinbutton"
        tabIndex={0}
        aria-label={c.label}
        aria-valuemin={c.min}
        aria-valuemax={c.max}
        aria-valuenow={value}
        aria-valuetext={textOf(value, c)}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        onClick={(e) => {
          const n = e.target instanceof HTMLElement ? e.target.dataset["n"] : undefined;
          if (n !== undefined) show(Number(n));
        }}
      >
        <div aria-hidden="true">{blanks}{rows}{blanks}</div>
      </div>
    </div>
  );
}
