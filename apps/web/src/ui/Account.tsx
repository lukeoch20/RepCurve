import React, { useState } from "react";
import { CloudError, type CloudProblem, type NameResult } from "../cloud/api";
import { useAccountInfo, type Account } from "../cloud/useAccount";
import type { CloudState } from "../cloud/sync";
import { EMPTY_DATA, type AppData } from "../model/types";
import { storageKey } from "../platform/channel";
import { ACCOUNT_REQUIRED, cloudConfig } from "../platform/cloudConfig";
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
  other: "That didn't work. Try again in a little while.",
};
const words = (e: unknown): string => PROBLEMS[e instanceof CloudError ? e.problem : "other"];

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
        .then((problem) => setError(problem ?? null), (e: unknown) => setError(words(e)))
        .finally(() => setBusy(false));
    },
  };
}

function UsernameForm(props: { account: Account; onDone: () => void; label: string }): React.ReactElement {
  const { sync, state } = props.account;
  const [name, setName] = useState(state.link.username ?? "");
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
      {task.error ? <p className="meta small warn" role="alert">{task.error}</p> : null}
      <button type="submit" className="btn primary" disabled={task.busy || !name.trim()}>{task.busy ? "Saving…" : <>{props.label} <Icon name="arrowRight" size={19} /></>}</button>
    </form>
  );
}

/** Email, then the emailed code. Signing in changes the account's state, which moves the screen on. */
function SignInForm(props: { account: Account; onSent?: (sent: boolean) => void; children?: React.ReactNode }): React.ReactElement {
  const { api, sync } = props.account;
  const [email, setEmail] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [sent, setSentState] = useState(false);
  const [code, setCode] = useState("");
  const task = useTask();
  const address = email.trim().toLowerCase();
  const setSent = (v: boolean) => {
    setSentState(v);
    props.onSent?.(v);
  };
  const send = () =>
    task.run(async () => {
      await api.sendCode(address);
      setSent(true);
      setCode("");
    });

  if (sent) {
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
        {task.error ? <p className="meta small warn" role="alert">{task.error}</p> : null}
        <button type="submit" className="btn primary" disabled={task.busy || code.length < 6}>{task.busy ? "Checking…" : <>Sign in <Icon name="arrowRight" size={19} /></>}</button>
        <div className="links">
          <button type="button" className="link" disabled={task.busy} onClick={send}>Send a new code</button>
          <button type="button" className="link" disabled={task.busy} onClick={() => setSent(false)}>Change email</button>
        </div>
        {props.children}
      </form>
    );
  }
  return (
    <>
    <form id="signin" className="stack-lg" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <p className="prose meta">Your workouts are backed up to your account. If you delete the app or change phones, sign in with the same email and they come back. There's no password: we email you a code.</p>
      <div className="field">
        <label htmlFor="signin-email">Email address</label>
        <input id="signin-email" className="input" type="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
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
      {task.error ? <p className="meta small warn" role="alert">{task.error}</p> : null}
    </form>
    {props.children}
    <div className="dock">
      <button type="submit" form="signin" className="btn primary" disabled={task.busy || !agreed || !/^\S+@\S+\.\S+$/.test(address)}>{task.busy ? "Sending…" : <>Email me a code <Icon name="arrowRight" size={19} /></>}</button>
    </div>
    </>
  );
}

function SignIn(props: { account: Account; onClose: () => void }): React.ReactElement {
  const { state } = props.account;
  const [sent, setSent] = useState(false);
  if (!state.link.person) {
    return (
      <Sheet title={sent ? "Check your inbox" : "Sign in or join"} onClose={props.onClose}>
        <SignInForm account={props.account} onSent={setSent} />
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
  const [sent, setSent] = useState(false);
  const { link, nameless } = account.state;
  return (
    <main className="app has-dock stack-lg">
      {link.person || sent ? (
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
            <UsernameForm account={account} onDone={() => window.scrollTo(0, 0)} label="Continue" />
          </section>
        ) : (
          <p className="meta" role="status">Looking for your workouts…</p>
        )
      ) : (
        <>
          <header className="stack">
            <h1 className="title">{sent ? "Check your inbox" : "Sign in or join"}</h1>
          </header>
          <SignInForm account={account} onSent={setSent}>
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
