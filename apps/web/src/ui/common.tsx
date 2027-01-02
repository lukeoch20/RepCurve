import React from "react";
import { createPortal } from "react-dom";
import { useFocusTrap } from "./focusTrap";
import buddyUrl from "../assets/brand/Buddy.svg";
import logoUrl from "../assets/brand/RepCurve.svg";
import logoNightUrl from "../assets/brand/RepCurve-Night.svg";

export function Seg<T extends string | number>(props: {
  value: T | undefined;
  options: { value: T; label: string; icon?: React.ReactNode }[];
  onChange: (v: T) => void;
  label: string;
}): React.ReactElement {
  return (
    <div className="seg" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={props.value === o.value} onClick={() => props.onChange(o.value)}>
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** The same one-of-several choice as separate chips in columns, for more options than fit a row. */
export function ChipGrid<T extends string | number>(props: { value: T | undefined; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; cols: 2 | 3 | 4 | 5 }): React.ReactElement {
  return (
    <div className={`grid-${props.cols}`} role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={String(o.value)} type="button" className="chip" aria-pressed={props.value === o.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Choice<T extends string>(props: {
  value: T | undefined;
  options: { value: T; label: string; hint?: string; disabled?: boolean; icon?: IconName }[];
  onChange: (v: T) => void;
  label: string;
}): React.ReactElement {
  return (
    <div className="choice" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        // An unavailable option stays focusable so its reason can be reached and read.
        <button
          key={o.value}
          type="button"
          aria-pressed={props.value === o.value}
          aria-disabled={o.disabled || undefined}
          className={o.icon ? "with-icon" : undefined}
          onClick={() => {
            if (!o.disabled) props.onChange(o.value);
          }}
        >
          {o.icon ? <i className="tile-icon"><Icon name={o.icon} /></i> : null}
          <b>{o.label}</b>
          {o.hint ? <span>{o.hint}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Toggle(props: { id: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }): React.ReactElement {
  return (
    <div className="toggle">
      <label htmlFor={props.id} className="grow">
        <span style={{ fontWeight: 700 }}>{props.label}</span>
        {props.hint ? <span className="meta small" style={{ display: "block" }}>{props.hint}</span> : null}
      </label>
      <input id={props.id} type="checkbox" role="switch" className="switch" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
    </div>
  );
}

export function Stepper(props: {
  label: string;
  value: string;
  unit: string;
  onDec: () => void;
  onInc: () => void;
  decDisabled?: boolean;
  incDisabled?: boolean;
}): React.ReactElement {
  return (
    <div className="stepper" role="group" aria-label={props.label}>
      <button type="button" aria-label={`Less ${props.label.toLowerCase()}`} onClick={props.onDec} disabled={props.decDisabled}>
        −
      </button>
      <div className="value" aria-live="polite">
        <b>{props.value}</b>
        <span>{props.unit}</span>
      </div>
      <button type="button" aria-label={`More ${props.label.toLowerCase()}`} onClick={props.onInc} disabled={props.incDisabled}>
        +
      </button>
    </div>
  );
}

export function Sheet(props: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  /** What the close button is called, when closing does something other than go away. */
  closeLabel?: string;
  /** For a sheet a stray tap or key press shouldn't close: tapping outside does nothing, and no button starts focused. */
  stay?: boolean;
  /** Focused on open instead of the close button. */
  initialFocus?: React.RefObject<HTMLElement>;
}): React.ReactElement {
  const dialog = React.useRef<HTMLDivElement>(null);
  // Focus stays inside while it's open (it moves in again when the content changes title),
  // Escape closes it, and focus goes back to whatever opened it.
  useFocusTrap(dialog, { onEscape: props.onClose, contentKey: props.title, ...(props.stay ? { initialFocus: dialog } : props.initialFocus ? { initialFocus: props.initialFocus } : {}) });
  // Rendered at the end of <body> so it never inherits styles from where it was opened.
  return createPortal(
    <div className="scrim" onClick={props.stay ? undefined : props.onClose}>
      <div ref={dialog} tabIndex={-1} className={`sheet${props.className ? ` ${props.className}` : ""}`} role="dialog" aria-modal="true" aria-label={props.title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-top spread">
          <h2 className="h2">{props.title}</h2>
          <button type="button" className="icon-btn" aria-label={props.closeLabel ?? "Close"} onClick={props.onClose}>
            <Icon name="close" />
          </button>
        </div>
        {props.children}
      </div>
    </div>,
    document.body,
  );
}

/** The RepCurve script wordmark, in the ink that suits light or dark. Decorative: screens name themselves in words. */
export function Logo(): React.ReactElement {
  return (
    <span className="logo" aria-hidden="true">
      <img className="day" src={logoUrl} alt="" width={576} height={153} />
      <img className="night" src={logoNightUrl} alt="" width={576} height={153} />
    </span>
  );
}

/** Buddy, the kettlebell with a thumbs up. */
export function Buddy(props: { size?: number }): React.ReactElement {
  return <img className="buddy" src={buddyUrl} alt="" width={350} height={344} style={{ height: "auto", ...(props.size ? { width: props.size } : {}) }} />;
}

const ART = {
  bell: <><path d="M9 66h101M23 72h70" strokeWidth="2" /><g transform="rotate(-18 60 40)"><rect x="16" y="35" width="88" height="10" rx="3" /><rect fill="#e74a31" x="24" y="18" width="13" height="44" rx="3" /><rect fill="#e74a31" x="83" y="18" width="13" height="44" rx="3" /><rect fill="#132938" x="14" y="24" width="9" height="32" rx="2" /><rect fill="#132938" x="97" y="24" width="9" height="32" rx="2" /><path d="M28 23v12m59-12v12" stroke="#fff0cb" strokeWidth="2" /></g></>,
  stopwatch: <g transform="rotate(14 60 41)"><path d="M60 7V19M40 27l-9-9M29 24l7-8" /><rect x="51" y="3" width="18" height="7" rx="2" fill="#d63323" /><circle cx="60" cy="45" r="30" /><path d="M60 45V20A25 25 0 0 1 84 51z" fill="#ffb725" stroke="none" /><circle cx="60" cy="45" r="24" fill="none" strokeDasharray="2 10.566" strokeWidth="4" /><path d="M60 45l13-17" stroke="#b02b1a" strokeWidth="4" /><circle cx="60" cy="45" r="3" fill="#132938" /></g>,
  house: <><path d="M28 36v31h65V35L61 11Z" /><path d="M71 28V13h12v23" fill="#132938" /><path d="m15 38 45-32 47 32-7 7-40-28-39 28Z" fill="#df3722" /><path d="M51 68V44h17v24M35 43h10v11H35zM75 43h10v11H75Z" fill="#ffbe22" /><path d="M13 68h94" /></>,
  shoe: <><path d="M4 24h32M12 35h14M14 45h12" /><path d="M22 52 41 14q15 18 27 8c-1 14 4 23 26 27 11 1 16 5 14 16H24z" /><path d="M22 53q23 6 37 6h49v9H22z" fill="#e74b33" /><path d="m43 35 9 10 22-9-21 18Z" fill="#132938" /><path d="m62 32 10-4m-7 11 10-5m-3 10 8-5" /></>,
  flag: <><path d="M26 75V9" /><path d="m30 8 81 20-81 25Z" fill="#dd4026" /><path d="M33 10v41M39 11v38" stroke="#fff1cf" /><path d="m59 19 3 7 8 1-6 5 2 7-7-4-6 4 2-7-6-5 8-1Z" stroke="none" /></>,
} as const;
export type ArtName = keyof typeof ART;

/** One of the design kit's spot illustrations. */
export function Art(props: { name: ArtName }): React.ReactElement {
  return (
    <svg className="art" viewBox="0 0 120 80" width="120" height="80" fill="#fff2d1" stroke="#132938" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      {ART[props.name]}
    </svg>
  );
}

function Spark(): React.ReactElement {
  return (
    <svg className="spark" width="20" height="28" viewBox="0 0 20 28" aria-hidden="true">
      <path d="M10 0 Q11 13 20 14 Q11 15 10 28 Q9 15 0 14 Q9 13 10 0" fill="currentColor" />
    </svg>
  );
}

/** A picture between two sparks: Buddy, or a spot illustration. */
export function Burst(props: { art?: ArtName }): React.ReactElement {
  return (
    <span className="burst" aria-hidden="true">
      <Spark />
      {props.art ? <Art name={props.art} /> : <Buddy />}
      <Spark />
    </span>
  );
}

/** The gold card at the top of a screen: a label, a big line, a small one, a picture, then any actions. */
export function Hero(props: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  /** The big line is the screen's own heading; otherwise it's a second-level one. */
  heading?: 1 | 2;
  art?: ArtName | "none";
  compact?: boolean;
  className?: string;
  children?: React.ReactNode;
  below?: React.ReactNode;
}): React.ReactElement {
  const H = props.heading === 1 ? "h1" : "h2";
  return (
    <section className={`hero${props.compact ? " compact" : ""}${props.className ? ` ${props.className}` : ""}`}>
      <div className="hero-row">
        <div className="hero-text">
          {props.eyebrow ? <p className="eyebrow">{props.eyebrow}</p> : null}
          <H className="title">{props.title}</H>
          {props.children}
        </div>
        {props.art === "none" ? null : <Burst {...(props.art ? { art: props.art } : {})} />}
      </div>
      {props.below}
    </section>
  );
}

/** A titled part of a screen: the heading with its rule and any action at the end, then the content. */
export function Section(props: { title: string; action?: React.ReactNode; id?: string; className?: string; label?: string; children: React.ReactNode }): React.ReactElement {
  return (
    <section className={`section${props.className ? ` ${props.className}` : ""}`} id={props.id} aria-label={props.label}>
      <div className="section-head">
        <h2 className="h2">{props.title}</h2>
        {props.action}
      </div>
      {props.children}
    </section>
  );
}

/** A question that opens to its answer. */
export function Fold(props: { title: string; children: React.ReactNode; openTitle?: string }): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const id = React.useId();
  return (
    <div className="why">
      <button type="button" className="why-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {props.title}
      </button>
      <div id={id} className="why-panel" hidden={!open}>{props.children}</div>
    </div>
  );
}

/** The bar at the top of a page opened from another one. */
export function TopBar(props: { onBack?: () => void; backLabel?: string; label?: React.ReactNode }): React.ReactElement {
  return (
    <div className="topbar">
      {props.onBack ? (
        <button type="button" className="icon-btn" aria-label={props.backLabel ?? "Back"} onClick={props.onBack}>
          <Icon name="chevronLeft" />
        </button>
      ) : <span />}
      <Logo />
      {props.label ? <span className="eyebrow">{props.label}</span> : <span />}
    </div>
  );
}

/** A row that opens something: an icon, a name with a line under it, and a chevron or what's set now. */
export function LineButton(props: { icon?: IconName; name: string; sub?: React.ReactNode; trail?: React.ReactNode; onClick: () => void; expanded?: boolean }): React.ReactElement {
  return (
    <button type="button" className="line" onClick={props.onClick} aria-expanded={props.expanded}>
      {props.icon ? <span className="tile-icon"><Icon name={props.icon} /></span> : null}
      <span className="grow">
        <span className="name">{props.name}</span>
        {props.sub ? <span className="sub">{props.sub}</span> : null}
      </span>
      {props.trail ?? <Icon name="chevronRight" size={18} />}
    </button>
  );
}

export const ICONS = {
  today: "M3 10 12 3l9 7v10h-6v-7H9v7H3z",
  plan: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 5 2.5 2.5 5-5",
  progress: "M3 20h18M4 16l5-6 4 3 7-9m-6 0h6v6",
  settings: "M4 6h5m4 0h7M4 12h9m4 0h3M4 18h3m4 0h9M9 4h4v4H9zM13 10h4v4h-4zM7 16h4v4H7z",
  chevronRight: "m9 6 6 6-6 6",
  chevronLeft: "m15 6-6 6 6 6",
  check: "m4 12 5 5L20 6",
  arrowRight: "M4 12h16m-7-7 7 7-7 7",
  trendUp: "m4 16 5-5 4 4 7-7M15 8h5v5",
  alert: "M2 20 12 3l10 17zM12 10v4m0 3v.1",
  dumbbell: "M7 12h10M4 6h3v12H4zM17 6h3v12h-3zM1.5 9v6m21-6v6",
  run: "M13 4a1.5 1.5 0 1 1 3 0 1.5 1.5 0 1 1-3 0M6 13l2-4 5-1-3 7 5 2 1 5m-6-7-2 4-4 2m9-13 3 4h4",
  bench: "M3 13h18M6 13v6M18 13v6M5 9h8",
  treadmill: "M4 17h13l3-9M7 17v3M16 17v3M15 5h3",
  mat: "M4 8h13a3 3 0 0 1 0 6H4zM4 14v3h13",
  wheel: "M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM3 12h3M18 12h3",
  bar: "M3 6h18M6 6v2M18 6v2M9 10h6v4H9z",
  band: "M5 8c4 0 4 8 8 8s4-8 6-8M5 6v4M19 6v4",
  rope: "M4.5 3h3v6h-3zM16.5 3h3v6h-3zM6 9c0 12 12 12 12 0",
  gym: "M2 9 12 3l10 6zM5 12v7m5-7v7m4-7v7m5-7v7M2 21h20",
  pairs: "M5 8v8M9 8v8M15 8v8M19 8v8M5 12h4M15 12h4",
  core: "M12 4v16M7 8h10M7 16h10M9 12h6",
  barbell: "M2 12h20M5 8v8M8 6v12M16 6v12M19 8v8",
  cable: "M5 3v18M5 5h9l4 4M18 9v6M16 15h4M5 21h4",
  machine: "M5 3v18h14M9 7h6v10H9zM9 10h6M9 13h6",
  bike: "M6 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 17l4-7h6l2 7M10 10l-1-3h-2M16 10l-1-4h2",
  rower: "M3 18h18M6 18v-3M18 18v-3M8 13l6-4 5 1M14 9a1.5 1.5 0 1 0 0-.01",
  stairs: "M4 20h5v-4h4v-4h4V8h3",
  elliptical: "M5 18a7 3 0 0 0 14 0 7 3 0 0 0-14 0M8 18 10 5M10 5h4",
  anchor: "M4 4h6v16H4zM10 12h4c2 0 3 2 6 2M18 12l2 2-2 2",
  slider: "M4 15a4 2 0 0 0 7 0 4 2 0 0 0-7 0M13 15a4 2 0 0 0 7 0 4 2 0 0 0-7 0M7 13V9M17 13V9",
  suspension: "M12 3v5M12 8l-5 9M12 8l5 9M5 17h4M15 17h4",
  // Day emblems: press up into a bar, pull a bar down, a star jump, head and shoulders, hips and legs
  push: "M5 3v4M19 3v4M5 5h14M12 21V8M8 12l4-4 4 4",
  pull: "M4 4h16M8 4v6M16 4v6M12 8v12M8.5 16.5 12 20l3.5-3.5",
  fullBody: "M14 4.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM12 7.5v7M4 7l8 4 8-4M7 21l5-6.5 5 6.5",
  upper: "M14 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM4 20v-5a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v5M9 20v-4M15 20v-4",
  lower: "M6 4h12M7 4 6 12l1.5 7M17 4l1 8-1.5 7M11 4l-.5 8 .5 7M13 4l.5 8-.5 7M4 20h7M13 20h7",
  pause: "M8 5v14m8-14v14",
  play: "M7 4l12 8-12 8z",
  refresh: "M21 12a9 9 0 1 1-3-6l2 2m0-6v6h-6",
  // Mobility: a joint and the arc it moves through
  mobility: "M3 19h18M15 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M3 18l7-8 6 8M6 5l4 5 5-1 5 4",
  // From the design kit
  home: "M3 10 12 3l9 7v10h-6v-7H9v7H3z",
  list: "M6 5H4v16h16V5h-2M8 3h8v5H8zM8 12h8m-8 4h6",
  plus: "M4 12h16M12 4v16",
  close: "M6 6l12 12M6 18 18 6",
  clock: "M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18M12 7v5l4 2",
  bell: "M9 19a3 3 0 0 0 6 0M4 17h16c-2-2-2-5-2-8A6 6 0 0 0 6 9q0 6-2 8M12 2v1",
  swap: "M3 8h17l-4-4m5 12H4l4 4",
  stop: "M6 6h12v12H6z",
  next: "M5 5l10 7-10 7zM19 5v14",
  heart: "M12 20 4 12C-2 4 8 1 12 7c4-6 14-3 8 5Z",
  share: "M4 11v10h16V11m-8 4V3m-5 5 5-5 5 5",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 5v2",
  user: "M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 21a8 7 0 0 1 16 0Z",
  cup: "M7 3h10v6a5 5 0 0 1-10 0ZM7 5H3q0 7 5 7m9-7h4q0 7-5 7m-4 2v6m-5 1h10",
  pen: "M4 16 16 4l4 4-12 12H4zM14 6l4 4",
  moon: "M20 16A9 9 0 0 1 8 4a9 9 0 1 0 12 12z",
  sun: "M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
  timer: "M12 5a8.5 8.5 0 1 0 .1 0M9 2h6M12 6v-4m6 5 2-2m-8 5v7m-3.5-3.5h7",
  style: "M12 3a9 9 0 1 0 0 18q3 0 2-3t4-4q4 0 3-5-2-6-9-6M7 10v.2M11 7v.2M16 8v.2M7 15v.2",
  data: "M4 6c0-4 16-4 16 0S4 10 4 6v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0",
} as const;

export type IconName = keyof typeof ICONS;

/** `drawn` gives the line a length of 1, so CSS can draw it with stroke-dashoffset. */
export function Icon(props: { name: IconName; size?: number; strokeWidth?: number; drawn?: boolean }): React.ReactElement {
  const s = props.size ?? 21;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={props.strokeWidth ?? 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[props.name]} {...(props.drawn ? { pathLength: 1 } : {})} />
    </svg>
  );
}
