import React, { useEffect, useMemo, useState } from "react";
import { loadUnitsFor } from "@repcurve/shared";
import { CardioRunner } from "./ui/CardioRunner";
import { DamagedData } from "./ui/DamagedData";
import { Finished } from "./ui/Finished";
import { MobilityFinished, MobilityRunner } from "./ui/MobilityRunner";
import { Knows, KnowsOpener } from "./ui/Knows";
import { Onboarding } from "./ui/Onboarding";
import { Plan } from "./ui/Plan";
import { Progress } from "./ui/Progress";
import { SessionRunner } from "./ui/SessionRunner";
import { Settings, type SettingsPage } from "./ui/Settings";
import { Today } from "./ui/Today";
import { TipsProvider } from "./ui/tips";
import { Buddy, Icon, Logo } from "./ui/common";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { EMPTY_DATA, type AppData } from "./model/types";
import { applyUpdate, onUpdateReady, updateOffered, updateReady } from "./platform/update";
import { dropSafetyCopy } from "./platform/safetyCopy";
import { IS_TEST, storageKey } from "./platform/channel";
import { StoreContext, useAppStore } from "./store/useAppStore";
import { STORAGE_FULL } from "./store/persistence";
import { BackupButton } from "./ui/Backup";
import { useNativeTimerAlerts } from "./ui/nativeAlerts";
import { Paywall, useAccess } from "./ui/Pro";
import { AccountContext, useAccount } from "./cloud/useAccount";
import { AccountQuestion, useAccountGate } from "./ui/Account";

type Tab = "today" | "plan" | "progress" | "settings";
const TABS: { id: Tab; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "plan", label: "Plan" },
  { id: "progress", label: "Progress" },
  { id: "settings", label: "Settings" },
];

function rememberedTab(): Tab {
  try {
    const t = localStorage.getItem(storageKey("tab")) as Tab | null;
    return t && TABS.some((x) => x.id === t) ? t : "today";
  } catch {
    return "today";
  }
}

export function App(): React.ReactElement {
  const saved = useAppStore();
  const account = useAccount(saved);
  // Data replaced on purpose here (a backup restored, or that undone) is matched up with the account.
  const sync = account?.sync;
  const raw = useMemo(
    () =>
      sync
        ? {
            ...saved,
            replaceAll: async (d: AppData) => {
              sync.replacing(true);
              try {
                await saved.replaceAll(d);
              } catch (e) {
                sync.replacing(false);
                throw e;
              }
            },
          }
        : saved,
    [saved, sync],
  );
  // App Store app: without RepCurve Pro, starting a workout opens the offer instead. Everything
  // else (plan, history, settings, backups) stays open, and a workout under way always finishes.
  const access = useAccess();
  const [paywall, setPaywall] = useState(false);
  const store = useMemo(
    () =>
      access === "open"
        ? raw
        : {
            ...raw,
            dispatch: (a: Parameters<typeof raw.dispatch>[0]) => {
              if (a.type === "start" || a.type === "mobilityStart") setPaywall(true);
              else raw.dispatch(a);
            },
          },
    [raw, access],
  );
  const [tab, setTab] = useState<Tab>(rememberedTab);
  const [editingSetup, setEditingSetup] = useState(false);
  // The saved setup can't be read and the person chose to set up again.
  const [setUpAgain, setSetUpAgain] = useState(false);
  // "What RepCurve knows", opened from Settings or Progress, over the tab it came from.
  const [knows, setKnows] = useState(false);
  // A page opened inside Settings; its tab goes back to the list.
  // Tapping a tab opens it at its first page, even from one of its own pages.
  const [visit, setVisit] = useState(0);
  const [settingsPage, setSettingsPage] = useState<SettingsPage | null>(null);
  const [update, setUpdate] = useState(updateReady);
  useEffect(() => onUpdateReady(() => setUpdate(true)), []);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey("tab"), tab);
    } catch {
      // per-device convenience only
    }
  }, [tab]);

  const { core, active, history } = store.data;
  // Data that isn't saved on this device can't be copied to an account, so the app opens as it is.
  const gate = useAccountGate(store.storage === "device" ? account : null, core !== null);
  useNativeTimerAlerts(active, core?.settings.sound ?? true);

  let body: React.ReactElement;
  if (!store.ready) {
    body = (
      <main className="app stack" style={{ paddingTop: "calc(48px + env(safe-area-inset-top, 0px))", alignItems: "center" }}>
        <Buddy />
        <Logo />
        <p className="meta">Loading your training…</p>
      </main>
    );
  } else if (!core && store.damagedCore && !setUpAgain) {
    body = <DamagedData text={store.damagedCore.text} onSetUpAgain={() => { setSetUpAgain(true); window.scrollTo(0, 0); }} />;
  } else if (gate && !active && !store.mobility && !store.finished) {
    body = gate;
  } else if (!core || editingSetup) {
    body = (
      <Onboarding
        {...(core ? { initial: { profile: core.profile, equipment: core.equipment, logged: core.state.strengthSessionsLogged, ...(core.locations ? { locations: core.locations } : {}) }, onCancel: () => setEditingSetup(false) } : {})}
        onDone={(profile, equipment, locations, recent) => {
          store.dispatch({ type: "setup", profile, equipment, locations, ...(recent ? { recent } : {}), now: Date.now() });
          setEditingSetup(false);
          setSetUpAgain(false);
          setTab("today");
        }}
      />
    );
  } else if (store.finished) {
    body = <Finished record={store.finished} core={core} history={history} units={loadUnitsFor(core.profile, core.equipment)} />;
  } else if (active) {
    body = active.plan.kind === "cardio" ? <CardioRunner core={core} active={active} /> : <SessionRunner core={core} active={active} />;
  } else if (store.mobility) {
    body = <MobilityRunner core={core} session={store.mobility} />;
  } else if (store.mobilityDone) {
    body = <MobilityFinished core={core} entry={store.mobilityDone} />;
  } else {
    body = (
      <>
        <main className="app">
          {knows ? (
            <Knows core={core} history={history} onClose={() => { setKnows(false); window.scrollTo(0, 0); }} />
          ) : (
            <KnowsOpener value={() => { setKnows(true); window.scrollTo(0, 0); }}>
              {tab === "today" ? <Today core={core} history={history} /> : null}
              {tab === "plan" ? <Plan key={visit} core={core} history={history} /> : null}
              {tab === "progress" ? <Progress key={visit} core={core} history={history} onToday={() => { setTab("today"); window.scrollTo(0, 0); }} /> : null}
              {tab === "settings" ? <Settings core={core} page={settingsPage} onPage={setSettingsPage} onEditSetup={() => setEditingSetup(true)} /> : null}
            </KnowsOpener>
          )}
        </main>
        <div className="tabbar">
          <nav aria-label="Sections">
            {TABS.map((t) => (
              <button key={t.id} type="button" aria-current={tab === t.id ? "page" : undefined} onClick={() => { setTab(t.id); setKnows(false); setSettingsPage(null); setVisit((v) => v + 1); window.scrollTo(0, 0); }}>
                <Icon name={t.id} size={24} />
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </>
    );
  }

  return (
    <StoreContext.Provider value={store}>
    <AccountContext.Provider value={account}>
      <div className="status-shade" aria-hidden="true" />
      {IS_TEST ? (
        <div className="test-strip" role="note">
          RepCurve Test · separate data
        </div>
      ) : null}
      {store.saveError ? (
        <div className="toast banner stop" role="alert">
          {store.saveError}
          {store.saveError === STORAGE_FULL ? <BackupButton label="Save a backup" /> : null}
          <button type="button" className="btn ghost" onClick={store.clearSaveError}>Dismiss</button>
        </div>
      ) : store.actionError ? (
        <div className="toast banner stop" role="alert">
          {store.actionError}
          <button type="button" className="btn ghost" onClick={store.clearActionError}>Dismiss</button>
        </div>
      ) : store.notice ? (
        <div className="toast banner info" role="status">
          {store.notice}
          <button type="button" className="btn ghost" onClick={store.clearNotice}>OK</button>
        </div>
      ) : null}
      {store.storageWarning ? (
        <div className="banner stop storage-warning" role="alert">{store.storageWarning}</div>
      ) : null}
      {gate || active || store.mobility || store.finished ? null : <AccountQuestion />}
      {update && updateOffered(active !== null || store.mobility !== null) ? (
        <div className="banner info storage-warning" role="status">
          <b>A new version of RepCurve is ready</b>
          <button type="button" className="btn" onClick={() => applyUpdate(store.data.active !== null || store.mobility !== null)}>Update now</button>
        </div>
      ) : null}
      <TipsProvider>
        <ErrorBoundary
          data={store.data}
          onReset={async () => {
            // As in Settings: the copy kept to undo a restore goes too, so the data can't come back.
            // The error log stays, in case the person still wants to report the crash.
            await dropSafetyCopy();
            await store.replaceAll(EMPTY_DATA);
          }}
        >
          {body}
        </ErrorBoundary>
        {paywall && access !== "open" ? <Paywall reason="start" onClose={() => setPaywall(false)} /> : null}
      </TipsProvider>
    </AccountContext.Provider>
    </StoreContext.Provider>
  );
}
