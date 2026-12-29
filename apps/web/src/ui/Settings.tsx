import { IS_NATIVE } from "../platform/runtime";
import { ProSettings } from "./Pro";
import { SUBSCRIPTION_ENABLED } from "../platform/subscription";
import { healthAvailable, healthBodyWeightKg, healthOn, setHealthOn } from "../platform/healthSync";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { parseBackup, previewBackup } from "../model/backup";
import { BackupPreviewList } from "./BackupPreview";
import { countLines, countsFrom } from "../model/counts";
import { clock } from "../model/format";
import { routesText } from "../model/looks";
import { EMPTY_DATA, REST_CHOICES, TRANSITION_CHOICES, type AppData, type Core, type SessionRecord } from "../model/types";
import { markBackedUp } from "../platform/backupReminder";
import { patsOn, setPatsOn } from "../platform/pats";
import { clearCrashLog } from "../platform/crashLog";
import { saveTextFile } from "../platform/download";
import { dropSafetyCopy, keepSafetyCopy, safetyCopy } from "../platform/safetyCopy";
import { applyStyle, FAMILIES, familyOf, loadStyle, saveStyle, type StyleFamily, type StyleId } from "../platform/style";
import { useStore } from "../store/useAppStore";
import { Seg, Toggle } from "./common";
import { useTips } from "./tips";
import { InstallCard } from "./Install";
import { backUp } from "./Backup";
import { ReminderSettings } from "./Reminders";
import { PrivacySettings } from "./Privacy";
import { ErrorLogSettings } from "./ErrorLog";
import { Lock, LookPreview, useLooks } from "./Looks";
import { KnowsLink } from "./Knows";
import { Disclaimer } from "./Disclaimer";
import { AccountSettings } from "./Account";
import { useAccountInfo } from "../cloud/useAccount";

const JUMPS: readonly [string, string][] = [
  ["set-workout", "Workout"],
  ["set-style", "Style"],
  ["set-you", "You"],
  ["set-reminders", "Reminders"],
  ...(IS_NATIVE && SUBSCRIPTION_ENABLED ? ([["set-pro", "Subscription"]] as [string, string][]) : []),
  ["set-data", "Your data"],
  ["set-privacy", "Privacy"],
];

export function Settings(props: { core: Core; onEditSetup: () => void }): React.ReactElement {
  const { core } = props;
  const store = useStore();
  const { dispatch, data, storage } = store;
  const s = core.settings;
  const account = useAccountInfo();
  const signedIn = account !== null && account.state.link.person !== null;
  const jumps = account ? [...JUMPS.slice(0, 3), ["set-account", "Account"] as const, ...JUMPS.slice(3)] : JUMPS;
  const [msg, setMsg] = useState<{ tone: "good" | "stop"; text: string } | null>(null);
  const [backupText, setBackupText] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [pendingImport, setPendingImport] = useState<AppData | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const units = core.profile.units;
  const setUnits = (u: typeof units) => {
    if (u === units) return;
    dispatch({ type: "setup", profile: { ...core.profile, units: u }, equipment: core.equipment, now: Date.now() });
  };

  const exportNow = async () => {
    const result = await backUp(data);
    if (!result) return;
    if (result.fallback) setBackupText(result.fallback);
    else setMsg({ tone: result.tone, text: result.text });
  };

  // The data as it was before the last restore, so the restore can be undone.
  const [undo, setUndo] = useState<{ savedAt: number; data: AppData } | null>(null);
  useEffect(() => {
    void safetyCopy().then(setUndo);
    // Bringing in the account's workouts keeps a copy too.
  }, [account?.state.link.base?.rev]);
  const restore = async (d: AppData) => {
    // Keep what's here first: a restore replaces everything.
    const kept = await keepSafetyCopy(data, Date.now());
    await replaceWith(d, kept ? "Backup restored. What was here before is kept on this device: Undo restore brings it back." : "Backup restored.");
    setUndo(kept ? await safetyCopy() : null);
  };

  /** Restore or reset, reporting failures; the store reloads from storage either way. */
  const replaceWith = async (d: AppData, done: string) => {
    try {
      await store.replaceAll(d);
      setMsg({ tone: "good", text: done });
    } catch {
      setMsg({ tone: "stop", text: "That didn't finish saving, so some data may not have changed. What you see now is what's saved; check it and try again." });
    }
  };

  const copyBackup = async () => {
    if (!backupText) return;
    try {
      await navigator.clipboard.writeText(backupText);
      markBackedUp(Date.now());
      setMsg({ tone: "good", text: "Backup copied. Paste it somewhere safe, like a note to yourself." });
    } catch {
      setMsg({ tone: "stop", text: "Couldn't copy. Select the text below and copy it." });
    }
  };

  const readImport = (text: string) => {
    const r = parseBackup(text);
    if (!r.ok) setMsg({ tone: "stop", text: r.error });
    else {
      setPendingImport(r.data);
      setMsg(null);
    }
  };

  const where =
    storage === "claude"
      ? "Saved to your Claude account, private to you, so it follows you to any device where you open this page. Use one device at a time: if another device saves first, this one loads its version."
      : storage === "device" && signedIn
        ? "Saved on this device, and backed up to your account."
        : storage === "device"
        ? "Saved on this device only. Export a backup now and then."
        : "Not being saved: storage isn't available here. Export a backup before closing.";

  return (
    <div className="stack-lg">
      <header className="stack">
        <p className="eyebrow">Settings</p>
        <h1 className="title">Make it yours</h1>
      </header>

      {/* A long page: jump straight to a section. */}
      <nav className="row-wrap jump" aria-label="Settings sections">
        {jumps.map(([id, label]) => (
          <button key={id} type="button" className="chip" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
            {label}
          </button>
        ))}
      </nav>

      {msg ? <div className={`banner ${msg.tone}`} role="status">{msg.text}</div> : null}

      <Disclaimer id="set-safety" />

      <section className="card stack jump-target" id="set-workout">
        <h2 className="h3">Rest timer</h2>
        <div className="field">
          <span className="label">Rest after each round</span>
          <div className="weights" role="group" aria-label="Rest after each round">
            {REST_CHOICES.map((sec) => (
              <button key={sec} type="button" className="chip num" aria-pressed={s.restSec === sec} onClick={() => dispatch({ type: "settings", settings: { restSec: sec } })}>
                {sec >= 60 ? clock(sec * 1000) : `${sec}s`}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="label">Switch time between the two exercises of a pair</span>
          <div className="weights" role="group" aria-label="Switch time">
            {TRANSITION_CHOICES.map((sec) => (
              <button key={sec} type="button" className="chip num" aria-pressed={s.transitionSec === sec} onClick={() => dispatch({ type: "settings", settings: { transitionSec: sec } })}>
                {sec}s
              </button>
            ))}
          </div>
        </div>
        <p className="meta small">Sessions are planned around these, so longer rests mean fewer rounds in the same time.</p>
        <div>
          <Toggle id="sound" label="Beep when rest is over" {...(IS_NATIVE ? { hint: "With your phone locked, a notification sounds instead" } : {})} checked={s.sound} onChange={(sound) => dispatch({ type: "settings", settings: { sound } })} />
          <Toggle id="awake" label="Keep the screen on during workouts" {...(IS_NATIVE ? {} : { hint: "Where your phone allows it" })} checked={s.keepAwake} onChange={(keepAwake) => dispatch({ type: "settings", settings: { keepAwake } })} />
          <Toggle id="haptics" label={IS_NATIVE ? "Haptics" : "Vibrate when you finish a set"} hint={IS_NATIVE ? "A tap for each set, a tick on each notch, a buzz when rest is over" : "On iPhone, a light tap (iOS 18 or newer)"} checked={s.haptics} onChange={(haptics) => dispatch({ type: "settings", settings: { haptics } })} />
          <Toggle id="reps-left" label="Count reps left" hint="For experienced lifters: log how many more reps you had, instead of Easy, Right or Too hard" checked={s.repsLeft === true} onChange={(repsLeft) => dispatch({ type: "settings", settings: { repsLeft } })} />
          <PatsToggle />
        </div>
      </section>

      <div className="jump-target" id="set-style"><StyleSettings history={data.history} core={core} /></div>

      <TipsSettings />

      <section className="card stack jump-target" id="set-you">
        <h2 className="h3">You and your equipment</h2>
        <div className="field">
          <span className="label">Body units</span>
          <Seg label="Units" value={units} onChange={setUnits} options={[{ value: "lb", label: "Pounds" }, { value: "kg", label: "Kilograms" }]} />
          {core.equipment.dumbbells.kind !== "none" ? (
            <span className="meta small">Weights always show in {core.equipment.dumbbells.unit}, as marked on your dumbbells. Change that under equipment.</span>
          ) : null}
        </div>
        <button type="button" className="btn" onClick={props.onEditSetup}>
          Edit profile, schedule and equipment
        </button>
        <p className="meta small">Your progress is kept when you change these.</p>
        <KnowsLink />
        {core.health ? (
          <div className="field">
            <span className="label">Health questions</span>
            <button type="button" className="btn" onClick={() => {
              dispatch({ type: "healthAgain" });
              setMsg({ tone: "good", text: "You'll get the questions again on Today." });
            }}>Answer them again</button>
          </div>
        ) : null}
      </section>

      <AccountSettings />

      <InstallCard />

      <div className="jump-target" id="set-reminders"><ReminderSettings core={core} /></div>

      <HealthSettings core={core} />

      <ProSettings />

      <section className="card stack jump-target" id="set-data">
        <h2 className="h3">Your data</h2>
        <p className="meta">{where}</p>
        <div className="row-wrap">
          <button type="button" className="btn" onClick={() => void exportNow()}>Export backup</button>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>Import from file</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void f.text().then(readImport);
            e.target.value = "";
          }} />
        </div>
        <p className="meta small">A backup is plain text with your body details, any areas you've flagged as sore and every session. Keep it to yourself: save it to your own files rather than sending it to anyone.</p>
        {backupText ? (
          <div className="stack">
            <p className="meta small">Copy this backup and keep it somewhere safe.</p>
            <button type="button" className="btn primary" onClick={() => void copyBackup()}>Copy backup</button>
            <textarea className="input" readOnly value={backupText} aria-label="Backup" onFocus={(e) => e.currentTarget.select()} />
          </div>
        ) : null}
        <div className="field">
          <label htmlFor="paste">Or paste a backup</label>
          <textarea id="paste" className="input" value={importText} onChange={(e) => setImportText(e.target.value)} placeholder='{"format":"repcurve-backup", …}' />
          <button type="button" className="btn" disabled={!importText.trim()} onClick={() => readImport(importText)}>Check backup</button>
        </div>
        {undo ? (
          <div className="banner info">
            <b>Undo the last restore</b>
            Your data from before the restore on {new Date(undo.savedAt).toLocaleDateString()} is kept on this device ({undo.data.history.length} sessions).
            <div className="row-wrap" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  const before = undo.data;
                  void replaceWith(before, "Restore undone: your data is back as it was.").then(async () => {
                    await dropSafetyCopy();
                    setUndo(null);
                  });
                }}
              >
                Undo restore
              </button>
              <button type="button" className="btn small ghost" onClick={() => void dropSafetyCopy().then(() => setUndo(null))}>
                Forget it
              </button>
            </div>
          </div>
        ) : null}
        {pendingImport ? (
          <div className="banner adjust">
            <b>Replace everything with this backup?</b>
            <BackupPreviewList preview={previewBackup(pendingImport, data)} />
            <p className="small" style={{ margin: "6px 0 0" }}>What's here now will be replaced, and kept on this device so you can undo it.</p>
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn" onClick={() => setPendingImport(null)}>Cancel</button>
              <button type="button" className="btn danger solid" onClick={() => {
                const d = pendingImport;
                setPendingImport(null);
                setImportText("");
                void restore(d);
              }}>Replace</button>
            </div>
          </div>
        ) : null}
      </section>

      <CountsSettings history={data.history} />

      <div className="jump-target" id="set-privacy"><PrivacySettings /></div>
      <ErrorLogSettings />

      <section className="card stack">
        <h2 className="h3">Start over</h2>
        {confirmReset ? (
          <div className="banner stop">
            <b>Delete everything?</b>
            Your profile, progress and every logged session will be gone. Export a backup first if you might want it.
            {signedIn ? " You'll be signed out here, and your account keeps its copy. To delete that too, use Delete account first." : ""}
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn" onClick={() => setConfirmReset(false)}>Cancel</button>
              <button
                type="button"
                className="btn danger solid"
                onClick={() => {
                  // The copy kept to undo a restore and the error log go too, so nothing is left behind.
                  clearCrashLog();
                  void dropSafetyCopy().then(() => {
                    setUndo(null);
                    return replaceWith(EMPTY_DATA, "Everything was deleted.");
                  });
                }}
              >
                Delete everything
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn danger" onClick={() => setConfirmReset(true)}>Reset all data</button>
        )}
      </section>

    </div>
  );
}

/** Counts from this person's own log, for them to share if they want to. */
function CountsSettings(props: { history: SessionRecord[] }): React.ReactElement | null {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const lines = useMemo(() => (open ? countLines(countsFrom(props.history)) : []), [open, props.history]);
  if (!props.history.some((r) => !r.skipped)) return null;
  const share = async () => {
    const r = await saveTextFile("repcurve-counts.txt", `RepCurve counts\n\n${lines.join("\n")}\n`, "RepCurve counts");
    setResult(r === "failed" ? "Couldn't make a file here. You can copy the counts above." : r === "declined" ? null : "Done. Only the counts above are in it.");
  };
  return (
    <section className="card stack">
      <h2 className="h3">How the plan is working</h2>
      <p className="meta">Simple counts from your log, like how often a weight was too heavy. They stay with your data unless you share them.</p>
      <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide the counts" : "Show the counts"}</button>
      {open ? (
        <>
          <ul className="howto-list" aria-label="Counts">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
          <button type="button" className="btn" onClick={() => void share()}>Save or share the counts</button>
          <p className="meta small">No name, age, body weight or dates are included.</p>
        </>
      ) : null}
      {result ? <p className="meta small" role="status">{result}</p> : null}
    </section>
  );
}

/**
 * The app's look, per device. Each look shows a small preview in its own colours and fonts;
 * Bluebird and Classic are free, and the others are earned (all open in the test app).
 */
function StyleSettings(props: { history: SessionRecord[]; core: Core }): React.ReactElement {
  const [style, setStyle] = useState<StyleId>(loadStyle);
  const current = familyOf(style);
  const looks = useLooks(props.history, props.core);
  // The look whose light and dark versions are showing, if any.
  const [open, setOpen] = useState<StyleFamily["id"] | null>(null);
  const choose = (id: StyleId) => {
    if (!looks.get(familyOf(id).id)?.open) return;
    setStyle(id);
    saveStyle(id);
    applyStyle(id);
  };
  const versions = (f: StyleFamily) => [
    { value: f.light, label: "Light" },
    { value: f.dark, label: "Dark" },
    ...(f.auto ? [{ value: f.auto, label: "Match phone" }] : []),
  ];
  return (
    <section className="card stack">
      <h2 className="h3">Style</h2>
      {/* Each look is its own one-item list, so its versions row below it isn't styled as a list item. */}
      <div className="style-list" role="group" aria-label="Style">
        {FAMILIES.map((f) => {
          const status = looks.get(f.id)!;
          const locked = !status.open;
          const expanded = open === f.id && !locked;
          return (
            <React.Fragment key={f.id}>
              <div className="choice">
                <button
                  type="button"
                  aria-pressed={current.id === f.id}
                  aria-expanded={locked ? undefined : expanded}
                  aria-disabled={locked || undefined}
                  onClick={() => {
                    if (!locked) setOpen(expanded ? null : f.id);
                  }}
                >
                  <LookPreview family={f} />
                  <span>{current.id === f.id ? `${f.hint} In use: ${versions(f).find((v) => v.value === style)!.label.toLowerCase()}.` : f.hint}</span>
                  {status.earned ? null : (
                    <span className="look-routes">
                      {locked ? <Lock /> : null}
                      {locked ? `Locked. Unlocks with: ${routesText(status)}.` : `Open in the test app. In RepCurve it unlocks with: ${routesText(status)}.`}
                    </span>
                  )}
                </button>
              </div>
              {expanded ? (
                <div className="style-versions">
                  <Seg label={`${f.name} version`} value={current.id === f.id ? style : undefined} options={versions(f)} onChange={choose} />
                </div>
              ) : null}
            </React.Fragment>
          );
        })}
      </div>
    </section>
  );
}

/** Apple Health, in the App Store app: save each workout there, and read body weight from it. */
function HealthSettings(props: { core: Core }): React.ReactElement | null {
  const { dispatch } = useStore();
  const [available, setAvailable] = useState(false);
  const [on, setOn] = useState(healthOn);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (IS_NATIVE) void healthAvailable().then(setAvailable);
  }, []);
  if (!IS_NATIVE || !available) return null;
  return (
    <section className="card stack jump-target" id="set-health">
      <h2 className="h3">Apple Health</h2>
      <Toggle
        id="health"
        label="Save workouts to Apple Health"
        hint="Each finished workout, with its time and estimated calories"
        checked={on}
        onChange={(v) =>
          void setHealthOn(v).then((now) => {
            setOn(now);
            setMsg(v && !now ? "Health didn't allow it. You can allow RepCurve in the Health app → Profile → Apps." : null);
          })
        }
      />
      {on ? (
        <button
          type="button"
          className="btn"
          onClick={() =>
            void healthBodyWeightKg().then((kg) => {
              if (kg === null) return setMsg("No body weight in Apple Health yet.");
              dispatch({ type: "healthWeight", kg });
              setMsg(`Body weight updated from Health: ${props.core.profile.units === "lb" ? `${Math.round(kg / 0.45359237)} lb` : `${Math.round(kg * 10) / 10} kg`}.`);
            })
          }
        >
          Use my weight from Health
        </button>
      ) : null}
      {props.core.healthWeight ? (
        <p className="meta small">Your weight is from Apple Health. It stays on this iPhone, out of iCloud and backups, so on a new iPhone tap the button again.</p>
      ) : null}
      {msg ? <span className="meta small" role="status">{msg}</span> : null}
    </section>
  );
}

/** The pat on the back after each exercise: on or off, for this device. */
function PatsToggle(): React.ReactElement {
  const [on, setOn] = useState(patsOn);
  return (
    <Toggle
      id="pats"
      label="Pat on the back after each exercise"
      hint="A quick cheer and a fun fact when you finish an exercise's sets"
      checked={on}
      onChange={(v) => {
        setPatsOn(v);
        setOn(v);
      }}
    />
  );
}

/** Tutorial tips: on or off, and a way to see them all again. */
function TipsSettings(): React.ReactElement | null {
  const tips = useTips();
  const [replayed, setReplayed] = React.useState(false);
  if (!tips) return null;
  return (
    <section className="card stack">
      <h2 className="h3">Tips</h2>
      <Toggle
        id="tips"
        label="Show tips"
        hint="Short notes on lifting basics and the app, the first time you meet each thing"
        checked={!tips.state.off}
        onChange={(on) => {
          tips.setOff(!on);
          setReplayed(false);
        }}
      />
      <button
        type="button"
        className="btn"
        style={{ alignSelf: "flex-start" }}
        onClick={() => {
          tips.replay();
          setReplayed(true);
        }}
      >
        Show all tips again
      </button>
      {replayed ? <p className="meta small" role="status">Tips start again from the beginning, on each screen as you visit it.</p> : null}
    </section>
  );
}
