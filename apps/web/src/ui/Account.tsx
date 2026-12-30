import React, { useState } from "react";
import { CloudError, type CloudProblem, type NameResult } from "../cloud/api";
import { useAccountInfo, type Account } from "../cloud/useAccount";
import type { CloudState } from "../cloud/sync";
import { EMPTY_DATA, type AppData } from "../model/types";
import { storageKey } from "../platform/channel";
import { ACCOUNT_REQUIRED, cloudConfig } from "../platform/cloudConfig";
import { providers, type Provider } from "../platform/providerSignIn";
import { clearCrashLog } from "../platform/crashLog";
import { dropSafetyCopy } from "../platform/safetyCopy";
import { useStore } from "../store/useAppStore";
import { BackupButton } from "./Backup";
import { Burst, Icon, Logo, Sheet, Toggle, TopBar } from "./common";
import { PrivacyLink } from "./Privacy";

const PROBLEMS: Record<CloudProblem, string> = {
  offline: "Can't reach the account server right now. Check your connection and try again in a little while.",
  signedOut: "You've been signed out. Sign in again.",
  code: "That code didn't work. Check it, or send a new one: each code works once and only for a short time.",
  wait: "Too many tries. Wait a few minutes, then try again.",
  email: "That email address can't be used. Check it for typos.",
  cancelled: "",
  provider: "That sign-in didn't work. Try again, or use another way.",
  other: "That didn't work. Try again in a little while.",
};
const words = (e: unknown): string => PROBLEMS[e instanceof CloudError ? e.problem : "other"];
const WAYS: Record<Provider, string> = { apple: "Apple", google: "Google" };

const NAMES: Record<Exclude<NameResult, "ok">, string> = {
  taken: "That username is taken. Try another.",
  reserved: "That username isn't available. Try another.",
  invalid: "Use 3 to 20 letters, numbers or underscores.",
};

/** A button's work: only one at a time, with what went wrong. */
function useTask(): { busy: boolean; error: string | null; run: (fn: () => Promise<string | void>) => void } {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    busy,
    error,
    run: (fn) => {
      if (busy) return;
      setBusy(true);
      setError(null);
      fn()
        .then((problem) => setError(problem ?? null), (e: unknown) => setError(words(e) || null))
        .finally(() => setBusy(false));
    },
  };
}

/** `first`: someone new, who also agrees here to their data being stored. Nothing is copied up before. */
function UsernameForm(props: { account: Account; onDone: () => void; label: string; first?: boolean }): React.ReactElement {
  const { sync, state } = props.account;
  const [name, setName] = useState(state.link.username ?? "");
  const [agreed, setAgreed] = useState(!props.first);
  const task = useTask();
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        task.run(async () => {
          const r = /^[A-Za-z0-9_]{3,20}$/.test(name.trim()) ? await sync.setUsername(name.trim()) : "invalid";
          if (r !== "ok") return NAMES[r];
          props.onDone();
        });
      }}
    >
      <div className="field">
        <label htmlFor="username">Username</label>
        <input id="username" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={20} aria-describedby="username-hint" />
        <span id="username-hint" className="meta small">3 to 20 letters, numbers or underscores. You can change it later.</span>
      </div>
      {props.first ? (
        <>
          <div className="card">
            <Toggle
              id="signin-agree"
              label="Store my data in my account"
              hint="Your email, username, profile, injuries, reasons for a break and workouts. Answers about health conditions and symptoms stay on this device. You can delete it at any time."
              checked={agreed}
              onChange={setAgreed}
            />
          </div>
          <PrivacyLink label="How it's kept" />
        </>
      ) : null}
      {task.error ? <p className="meta small warn" role="alert">{task.error}</p> : null}
      <button type="submit" className="btn primary" disabled={task.busy || !agreed || !name.trim()}>{task.busy ? "Saving…" : <>{props.label} <Icon name="arrowRight" size={19} /></>}</button>
    </form>
  );
}

/** The providers' own marks, as their button rules ask. Apple's is the one built into the iPhone's font. */
const MARKS: Record<Provider, React.ReactElement> = {
  apple: <span className="mark" aria-hidden="true">{"\uF8FF"}</span>,
  google: (
    <svg className="mark" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  ),
};

type Step = "ways" | "email" | "code";
const TITLES: Record<Step, string> = { ways: "Sign in or join", email: "Your email", code: "Check your inbox" };
/** Where signing in starts: the choice, or straight at the email when that's the only way. */
const firstStep = (): Step => (providers().length ? "ways" : "email");
const titleOf = (step: Step): string => (step === firstStep() ? TITLES.ways : TITLES[step]);

/**
 * Apple, Google or email, then the emailed code. Signing in changes the account's state, which moves
 * the screen on. `children` show under the first step only.
 */
function SignInForm(props: { account: Account; step: Step; onStep: (step: Step) => void; children?: React.ReactNode }): React.ReactElement {
  const { api, sync } = props.account;
  const { step, onStep } = props;
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [asking, setAsking] = useState<Provider | null>(null);
  const task = useTask();
  const address = email.trim().toLowerCase();
  const send = () =>
    task.run(async () => {
      await api.sendCode(address);
      onStep("code");
      setCode("");
    });
  const error = task.error ? <p className="meta small warn" role="alert">{task.error}</p> : null;
  const why = "Your workouts are backed up to your account. If you delete the app or change phones, sign in";

  if (step === "ways") {
    return (
      <>
        <p className="prose meta">{why} the same way and they come back.</p>
        <div className="stack">
          {providers().map((p) => (
            <button
              key={p}
              type="button"
              className={`btn big provider ${p}`}
              disabled={task.busy}
              onClick={() => {
                setAsking(p);
                task.run(() => sync.signInWith(p));
              }}
            >
              {MARKS[p]}
              {task.busy && asking === p ? "Signing in…" : `Continue with ${WAYS[p]}`}
            </button>
          ))}
          <button type="button" className="btn big provider" disabled={task.busy} onClick={() => onStep("email")}>
            <Icon name="mail" size={21} />
            Continue with email
          </button>
        </div>
        {error}
        <p className="meta small">Been here before? Use the same button as last time, so you land in the same account.</p>
        <PrivacyLink label="How it's kept" />
        {props.children}
      </>
    );
  }
  if (step === "code") {
    return (
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          task.run(() => sync.signIn(address, code));
        }}
      >
        <p className="prose meta">We emailed a code to <b>{address}</b>. It can take a minute, and may land in spam.</p>
        <div className="field">
          <label htmlFor="signin-code">Code</label>
          <input id="signin-code" className="input code num" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 10))} />
        </div>
        {error}
        <button type="submit" className="btn primary" disabled={task.busy || code.length < 6}>{task.busy ? "Checking…" : <>Sign in <Icon name="arrowRight" size={19} /></>}</button>
        <div className="links">
          <button type="button" className="link" disabled={task.busy} onClick={send}>Send a new code</button>
          <button type="button" className="link" disabled={task.busy} onClick={() => onStep("email")}>Change email</button>
        </div>
      </form>
    );
  }
  const only = firstStep() === "email";
  return (
    <>
      <form id="signin" className="stack-lg" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <p className="prose meta">{only ? `${why} with the same email and they come back. ` : ""}There's no password: we email you a code.</p>
        <div className="field">
          <label htmlFor="signin-email">Email address</label>
          <input id="signin-email" className="input" type="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {only ? <PrivacyLink label="How it's kept" /> : <button type="button" className="link" disabled={task.busy} onClick={() => onStep("ways")}>Other ways to sign in</button>}
        {error}
      </form>
      {only ? props.children : null}
      <div className="dock">
        <button type="submit" form="signin" className="btn primary" disabled={task.busy || !/^\S+@\S+\.\S+$/.test(address)}>{task.busy ? "Sending…" : <>Email me a code <Icon name="arrowRight" size={19} /></>}</button>
      </div>
    </>
  );
}

function SignIn(props: { account: Account; onClose: () => void }): React.ReactElement {
  const { state } = props.account;
  const [step, setStep] = useState(firstStep);
  if (!state.link.person) {
    return (
      <Sheet title={titleOf(step)} onClose={props.onClose}>
        <SignInForm account={props.account} step={step} onStep={setStep} />
      </Sheet>
    );
  }
  // Someone new picks a username next, on the account screen (AccountGate).
  return (
    <Sheet title="You're signed in" onClose={props.onClose}>
      <p className="prose" role="status">{state.problem ? syncWords(props.account) : state.link.username ? `Welcome back, ${state.link.username}.` : "Looking for your workouts…"}</p>
      <button type="button" className="btn primary" onClick={props.onClose}>Done</button>
    </Sheet>
  );
}

const APPLE_LEFT = "Your RepCurve account is deleted. To take RepCurve off your Apple Account too: iPhone Settings, your name, Sign in with Apple.";
const SKIPPED = storageKey("accountSkipped");
const skipped = (): boolean => {
  try {
    return localStorage.getItem(SKIPPED) !== null;
  } catch {
    return false;
  }
};
const required = (): boolean => cloudConfig()?.required ?? ACCOUNT_REQUIRED;

/**
 * Whether the account screen comes before the app. Never because the server can't be reached or ended
 * the sign-in by itself: someone already using RepCurve keeps their workouts either way.
 */
export function accountFirst(state: CloudState, hasPlan: boolean, must: boolean, notNow: boolean): boolean {
  const { person, base, ended } = state.link;
  // Signed in: a username to pick, or workouts on their way back.
  if (person) return state.nameless || (!hasPlan && !base && state.syncing && !state.problem);
  if (ended) return false;
  return must || (!hasPlan && !notNow);
}

/** The account screen, or null when the app should show. */
export function useAccountGate(account: Account | null, hasPlan: boolean): React.ReactElement | null {
  const [notNow, setNotNow] = useState(skipped);
  if (!account || !accountFirst(account.state, hasPlan, required(), notNow)) return null;
  return (
    <AccountGate
      account={account}
      {...(required()
        ? {}
        : {
            onSkip: () => {
              try {
                localStorage.setItem(SKIPPED, "1");
              } catch {
                // asked again next time
              }
              setNotNow(true);
            },
          })}
    />
  );
}

function AccountGate(props: { account: Account; onSkip?: () => void }): React.ReactElement {
  const { account } = props;
  const store = useStore();
  const [confirm, setConfirm] = useState(false);
  const [step, setStep] = useState(firstStep);
  const { link, nameless, appleLeft } = account.state;
  return (
    <main className="app has-dock stack-lg">
      {link.person || step !== firstStep() ? (
        <TopBar label="Account" />
      ) : (
        <div className="poster">
          <Burst />
          <Logo />
        </div>
      )}
      {link.person ? (
        nameless ? (
          <section className="stack">
            <h1 className="title">Pick a username</h1>
            <p className="meta">You're making a new account with {link.person.email}.</p>
            <UsernameForm first account={account} onDone={() => window.scrollTo(0, 0)} label="Continue" />
            <p className="meta small">Had an account already? You may have signed in another way last time.</p>
            <button type="button" className="link" onClick={() => { setStep(firstStep()); void account.sync.signOut(); }}>Sign in another way</button>
          </section>
        ) : (
          <p className="meta" role="status">Looking for your workouts…</p>
        )
      ) : (
        <>
          <header className="stack">
            <h1 className="title">{titleOf(step)}</h1>
            {appleLeft ? <p className="banner info" role="status">{APPLE_LEFT}</p> : null}
          </header>
          <SignInForm account={account} step={step} onStep={(s) => { setStep(s); window.scrollTo(0, 0); }}>
          {props.onSkip ? <button type="button" className="btn ghost" onClick={props.onSkip}>Not now</button> : null}
          {store.data.core ? (
            <section className="card stack">
              <h2 className="h3">Workouts on this phone</h2>
              <p className="meta">{count(store.data)} still here. Sign in to carry on with them.</p>
              <div className="row-wrap">
                <BackupButton label="Save a backup file" />
                {confirm ? null : <button type="button" className="btn small danger" onClick={() => setConfirm(true)}>Delete from this phone</button>}
              </div>
              {confirm ? (
                <div className="banner stop">
                  <b>Delete everything on this phone?</b>
                  Your profile, progress and every workout saved here will be gone.
                  <div className="row" style={{ marginTop: 10 }}>
                    <button type="button" className="btn" onClick={() => setConfirm(false)}>Cancel</button>
                    <button
                      type="button"
                      className="btn danger solid"
                      onClick={() => {
                        clearCrashLog();
                        // If it didn't finish, what's left still shows here.
                        void dropSafetyCopy().then(() => store.replaceAll(EMPTY_DATA)).catch(() => {}).finally(() => setConfirm(false));
                      }}
                    >
                      Delete everything
                    </button>
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}
          </SignInForm>
        </>
      )}
    </main>
  );
}

/** On the first screen, for someone who had RepCurve before. */
export function SignInLink(): React.ReactElement | null {
  const account = useAccountInfo();
  const [open, setOpen] = useState(false);
  if (!account) return null;
  const { person } = account.state.link;
  return (
    <>
      {person ? (
        <p className="meta small" role="status">Signed in as {person.email}. {account.state.syncing ? "Looking for your workouts…" : account.state.problem ? syncWords(account) : "There are no workouts in this account yet."}</p>
      ) : (
        <button type="button" className="btn" onClick={() => setOpen(true)}>I have an account</button>
      )}
      {open ? <SignIn account={account} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function syncWords(a: Account): string {
  const { syncing, problem, question, link } = a.state;
  if (question) return "Waiting for you to choose which workouts to keep.";
  if (problem === "damaged") return "The copy in your account can't be read, so it's been left alone. Everything on this phone is still saved here. Export a backup, and contact support.";
  if (problem) return "Can't back up right now. Your workouts are still saved on this phone, and RepCurve keeps trying.";
  if (syncing && link.lastAt === null) return "Backing up…";
  if (link.lastAt === null) return "Not backed up yet.";
  return `Backed up ${new Date(link.lastAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.`;
}

/** Settings: the account, whether it's up to date, signing out and deleting it. */
export function AccountSettings(): React.ReactElement | null {
  const account = useAccountInfo();
  const [signIn, setSignIn] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const task = useTask();
  if (!account) return null;
  const { sync, state } = account;
  const { person, username } = state.link;
  return (
    <section className="card stack" id="set-account">
      {person ? (
        <>
          <p className="meta">
            {username ? <><b>{username}</b> · </> : null}
            {person.email}
          </p>
          {person.way && person.way !== "email" ? <p className="meta small">Using Sign in with {WAYS[person.way]}.</p> : null}
          <p className="meta small" role="status">{syncWords(account)}</p>
          {renaming ? <UsernameForm account={account} onDone={() => setRenaming(false)} label="Save username" /> : null}
          <div className="row-wrap">
            <button type="button" className="btn" disabled={state.syncing || state.question !== null} onClick={() => void sync.now()}>{state.syncing ? "Backing up…" : "Back up to account"}</button>
            <button type="button" className="btn" onClick={() => setRenaming(!renaming)}>{renaming ? "Keep username" : username ? "Change username" : "Pick a username"}</button>
            <button type="button" className="btn" onClick={() => { setDeleted(false); void sync.signOut(); }}>Sign out</button>
          </div>
          <p className="meta small">Signing out leaves your workouts on this phone and in your account.</p>
          {confirm ? (
            <div className="banner stop">
              <b>Delete your account?</b>
              Your email, username and the workouts in your account are deleted for good, straight away. The workouts on this phone stay{required() ? ", but you'll need an account to open them" : ""}.
              {task.error ? <p className="small" role="alert" style={{ margin: "6px 0 0" }}>{task.error} Your account hasn't been deleted.</p> : null}
              <div className="row" style={{ marginTop: 10 }}>
                <button type="button" className="btn" disabled={task.busy} onClick={() => setConfirm(false)}>Cancel</button>
                <button
                  type="button"
                  className="btn danger solid"
                  disabled={task.busy}
                  onClick={() =>
                    task.run(async () => {
                      await sync.deleteAccount();
                      setConfirm(false);
                      setDeleted(true);
                    })
                  }
                >
                  {task.busy ? "Deleting…" : "Delete account"}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn danger" onClick={() => setConfirm(true)}>Delete account</button>
          )}
        </>
      ) : (
        <>
          {deleted ? <p className="meta small" role="status">Your account was deleted. Your workouts are still on this phone.</p> : null}
          {state.appleLeft ? <p className="meta small">{APPLE_LEFT}</p> : null}
          {state.link.ended ? <p className="meta small warn" role="status">You've been signed out, so workouts aren't being backed up. They're still saved on this phone. Sign in to carry on.</p> : null}
          <p className="meta">Back up your workouts, and get them back on a new phone or after deleting the app.</p>
          <button type="button" className="btn" onClick={() => setSignIn(true)}>Create an account or sign in</button>
        </>
      )}
      {signIn ? <SignIn account={account} onClose={() => setSignIn(false)} /> : null}
    </section>
  );
}

const count = (d: AppData): string => {
  const n = d.history.filter((r) => !r.skipped).length;
  return `${n} workout${n === 1 ? "" : "s"}`;
};

/** Over every tab: this phone and the account hold different workouts, or backing up has stopped. */
export function AccountQuestion(): React.ReactElement | null {
  const account = useAccountInfo();
  const [sure, setSure] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const q = account?.state.question;
  if (account && (account.state.link.ended || signIn)) {
    return (
      <>
        {account.state.link.ended ? (
          <div className="banner adjust storage-warning" role="status">
            <b>You've been signed out</b>
            Your workouts are still saved on this phone, but they aren't being backed up.
            <div className="row-wrap" style={{ marginTop: 10 }}>
              <button type="button" className="btn small" onClick={() => setSignIn(true)}>Sign in</button>
            </div>
          </div>
        ) : null}
        {signIn ? <SignIn account={account} onClose={() => setSignIn(false)} /> : null}
      </>
    );
  }
  if (!account || !q) return null;
  const answer = (keep: "account" | "phone") => {
    setSure(false);
    void account.sync.answer(keep);
  };
  if (!q.cloud) {
    return (
      <div className="banner adjust storage-warning" role="alert">
        <b>Add this phone's workouts to your account?</b>
        The {count(q.local)} on this phone were last backed up to a different account.
        <div className="row-wrap" style={{ marginTop: 10 }}>
          <button type="button" className="btn small" onClick={() => answer("phone")}>Add them</button>
          <button type="button" className="btn small ghost" onClick={() => void account.sync.signOut()}>Sign out</button>
        </div>
      </div>
    );
  }
  return (
    <div className="banner adjust storage-warning" role="alert">
      <b>Which workouts do you want to keep?</b>
      {sure
        ? `The ${count(q.cloud)} in your account will be replaced by the ${count(q.local)} on this phone. This can't be undone.`
        : `Your account has ${count(q.cloud)} and this phone has ${count(q.local)}, and they don't match. If you use the account's, this phone's are kept here so you can undo it in Settings.`}
      <div className="row-wrap" style={{ marginTop: 10 }}>
        {sure ? (
          <>
            <button type="button" className="btn small" onClick={() => setSure(false)}>Cancel</button>
            <button type="button" className="btn small danger solid" onClick={() => answer("phone")}>Replace the account's</button>
          </>
        ) : (
          <>
            <button type="button" className="btn small" onClick={() => answer("account")}>Use my account's</button>
            <button type="button" className="btn small" onClick={() => setSure(true)}>Keep this phone's</button>
          </>
        )}
      </div>
    </div>
  );
}
