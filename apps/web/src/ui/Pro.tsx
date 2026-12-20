/**
 * RepCurve Pro in the App Store app: the paywall sheet, the Settings section, and the hook that
 * says whether a workout can start. Elsewhere (web app, claude.ai page) none of it shows, and
 * while SUBSCRIPTION_ENABLED is false (the free launch) it doesn't show in the app either.
 */
import React, { useEffect, useState } from "react";
import { CurveMark, Sheet } from "./common";
import { BackupButton } from "./Backup";
import { storeKit, type StoreProduct, type StoreStatus } from "../platform/native";
import { IS_NATIVE } from "../platform/runtime";
import {
  PRIVACY_URL,
  SUBSCRIPTION_ENABLED,
  TERMS_URL,
  decideAccess,
  offerWords,
  onStatus,
  publishStatus,
  readCache,
  statusWords,
  storeAvailable,
  type Access,
} from "../platform/subscription";

/** The person's subscription status as StoreKit last reported it, or null before it answers. */
export function useProStatus(): StoreStatus | null {
  const [status, setStatus] = useState<StoreStatus | null>(null);
  useEffect(() => (IS_NATIVE && SUBSCRIPTION_ENABLED ? onStatus(setStatus) : undefined), []);
  return status;
}

/** Whether new workouts can start: always "open" outside the App Store app. */
export function useAccess(): Access {
  const status = useProStatus();
  const [plugin, setPlugin] = useState<boolean | null>(IS_NATIVE && SUBSCRIPTION_ENABLED ? null : false);
  useEffect(() => {
    if (IS_NATIVE && SUBSCRIPTION_ENABLED) void storeAvailable().then(setPlugin);
  }, []);
  return decideAccess({ native: IS_NATIVE, pluginAvailable: plugin, status, cached: readCache(), now: Date.now() });
}

function useProduct(): StoreProduct | null {
  const [product, setProduct] = useState<StoreProduct | null>(null);
  useEffect(() => {
    void (async () => {
      const p = await storeKit();
      if (!p) return;
      try {
        const got = await p.product();
        if (got.found) setProduct(got);
      } catch {
        // keep the fallback wording
      }
    })();
  }, []);
  return product;
}

/** Restore purchases, Redeem a code, and the two links Apple wants beside every subscription offer. */
function ProLinks(props: { onMessage: (m: string) => void; busy: boolean; setBusy: (b: boolean) => void }): React.ReactElement {
  const restore = async () => {
    const p = await storeKit();
    if (!p) return;
    props.setBusy(true);
    try {
      const s = await p.restore();
      publishStatus(s);
      props.onMessage(s.active ? "RepCurve Pro restored." : "No RepCurve Pro subscription found for this Apple Account.");
    } catch {
      props.onMessage("Couldn't reach the App Store. Try again when you're online.");
    } finally {
      props.setBusy(false);
    }
  };
  const redeem = async () => {
    const p = await storeKit();
    if (!p) return;
    try {
      await p.redeemCode();
      // A redeemed code arrives through StoreKit's updates, which publish the new status.
      publishStatus(await p.status());
    } catch {
      props.onMessage("Couldn't open code redemption. You can also redeem a code in the App Store: your account → Redeem Gift Card or Code.");
    }
  };
  return (
    <>
      <div className="row-wrap" style={{ gap: 4 }}>
        <button type="button" className="btn ghost" disabled={props.busy} onClick={() => void restore()}>Restore purchases</button>
        <button type="button" className="btn ghost" disabled={props.busy} onClick={() => void redeem()}>Redeem a code</button>
      </div>
      <p className="meta small">
        <a href={TERMS_URL} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>Terms of Use</a>
        {" · "}
        <a href={PRIVACY_URL} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>Privacy Policy</a>
      </p>
    </>
  );
}

/** The offer: shown when someone without Pro starts a workout, or opens it from Settings. */
export function Paywall(props: { onClose: () => void; reason?: "start" | "settings" }): React.ReactElement {
  const product = useProduct();
  const status = useProStatus();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const words = offerWords(product);

  // Subscribed from another screen, a code, or a restore: nothing left to sell.
  useEffect(() => {
    if (status?.active && props.reason === "start") props.onClose();
  }, [status, props]);

  const buy = async () => {
    const p = await storeKit();
    if (!p) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await p.purchase();
      if (r.outcome === "purchased" && r.status) {
        publishStatus(r.status);
        props.onClose();
      } else if (r.outcome === "pending") setMsg("Waiting for approval. RepCurve Pro opens as soon as it's approved.");
      else if (r.outcome === "failed" || r.outcome === "unavailable") setMsg("The App Store couldn't finish that. Nothing was charged. Try again in a moment.");
    } catch {
      setMsg("The App Store couldn't finish that. Nothing was charged. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="RepCurve Pro" onClose={props.onClose}>
      <div className="stack" style={{ alignItems: "flex-start" }}>
        <CurveMark size={40} />
        <h2 className="h2">{props.reason === "start" ? "Your plan is ready" : "Train with RepCurve Pro"}</h2>
        <ul className="howto-list">
          <li>A plan built around your body, goal, time and equipment, that adjusts every session.</li>
          <li>Guided workouts with rest timers, haptics and Lock Screen countdowns.</li>
          <li>Progress, records, projections and mobility routines.</li>
          <li>No ads, no account. Your training stays on your phone.</li>
        </ul>
        {msg ? <div className="banner info" role="status">{msg}</div> : null}
        <p className="h3 num">{words.headline}</p>
        <button type="button" className="btn primary big" disabled={busy} onClick={() => void buy()}>
          {busy ? "One moment…" : words.button}
        </button>
        <p className="meta small">{words.terms}</p>
        <ProLinks onMessage={setMsg} busy={busy} setBusy={setBusy} />
        <p className="meta small">Without Pro you can still see your plan, history and progress, change settings, and save a backup.</p>
        <BackupButton label="Save a backup" />
      </div>
    </Sheet>
  );
}

/** Settings → Subscription: status, manage, restore, redeem. */
export function ProSettings(): React.ReactElement | null {
  const status = useProStatus();
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [offer, setOffer] = useState(false);
  useEffect(() => {
    if (IS_NATIVE && SUBSCRIPTION_ENABLED) void storeAvailable().then(setAvailable);
  }, []);
  if (!IS_NATIVE || !SUBSCRIPTION_ENABLED || !available) return null;
  const manage = async () => {
    const p = await storeKit();
    const r = p ? await p.manage().catch(() => ({ shown: false })) : { shown: false };
    if (!r.shown) setMsg("Open Settings → your name → Subscriptions to manage RepCurve Pro.");
  };
  return (
    <section className="card stack jump-target" id="set-pro">
      <h2 className="h3">Subscription</h2>
      <p className="prose">{statusWords(status, Date.now())}</p>
      {status?.active ? (
        <button type="button" className="btn" onClick={() => void manage()}>Manage subscription</button>
      ) : (
        <button type="button" className="btn primary" onClick={() => setOffer(true)}>See RepCurve Pro</button>
      )}
      <ProLinks onMessage={setMsg} busy={busy} setBusy={setBusy} />
      {msg ? <span className="meta small" role="status">{msg}</span> : null}
      {offer ? <Paywall reason="settings" onClose={() => setOffer(false)} /> : null}
    </section>
  );
}
