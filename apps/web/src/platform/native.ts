/**
 * The App Store app's native features, through Capacitor plugins: haptics, local notifications,
 * the share sheet, keeping the screen on, the status bar, text size, the rating prompt and the
 * app's own Swift plugins (Apple Health, the Lock Screen rest timer).
 *
 * Every function is safe to call from any build. Outside the iOS app it does nothing (or
 * returns null/false), and the plugin code isn't in the web bundles at all: each import sits
 * behind the build-time `__RUNTIME__` check, which Vite folds away.
 */
import type { Reminders } from "../model/calendar";

declare const __RUNTIME__: "pwa" | "artifact" | "ios";
const NATIVE = typeof __RUNTIME__ !== "undefined" && __RUNTIME__ === "ios";

/** Runs a native call, swallowing failures: every native feature here is a nicety. */
async function quietly<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

// ---- Haptics ---------------------------------------------------------------------------------

/**
 * What a buzz is for. set: a set logged. session: a session finished or a new record.
 * check: a warm-up step ticked off. checkAll: the last one, so the warm-up is done.
 * tick: a stepper or a choice moved one notch. rest: a rest or switch is over. warning: something
 * that needs care (it hurt, deleting).
 */
export type NativeHaptic = "set" | "session" | "check" | "checkAll" | "tick" | "rest" | "warning";

export async function nativeHaptic(kind: NativeHaptic): Promise<boolean> {
  if (!NATIVE) return false;
  return (
    (await quietly(async () => {
      const { Haptics, ImpactStyle, NotificationType } = await import("@capacitor/haptics");
      if (kind === "set") await Haptics.impact({ style: ImpactStyle.Medium });
      else if (kind === "check") await Haptics.impact({ style: ImpactStyle.Light });
      else if (kind === "checkAll") {
        await Haptics.impact({ style: ImpactStyle.Heavy });
        await new Promise((r) => setTimeout(r, 130));
        await Haptics.impact({ style: ImpactStyle.Heavy });
      } else if (kind === "tick") await Haptics.selectionChanged();
      else if (kind === "rest") await Haptics.notification({ type: NotificationType.Success });
      else if (kind === "warning") await Haptics.notification({ type: NotificationType.Warning });
      else {
        await Haptics.impact({ style: ImpactStyle.Heavy });
        await new Promise((r) => setTimeout(r, 140));
        await Haptics.notification({ type: NotificationType.Success });
      }
      return true;
    })) ?? false
  );
}

// ---- Notifications ---------------------------------------------------------------------------

/** Notification ids: one for the timer alert, and one per weekday for training reminders. */
const TIMER_ID = 1;
const REMINDER_BASE = 100;

/** Asks once for permission to notify; true when allowed. */
export async function notificationsAllowed(ask = true): Promise<boolean> {
  if (!NATIVE) return false;
  return (
    (await quietly(async () => {
      const { LocalNotifications } = await import("@capacitor/local-notifications");
      let p = await LocalNotifications.checkPermissions();
      if (p.display === "prompt" || p.display === "prompt-with-rationale") {
        if (!ask) return false;
        p = await LocalNotifications.requestPermissions();
      }
      return p.display === "granted";
    })) ?? false
  );
}

/** The one pending timer alert: when a rest, a switch or a cardio segment ends. */
export interface TimerAlert {
  at: number;
  title: string;
  body: string;
}

/** Schedules the timer alert in place of any earlier one, or with null just cancels it. */
export async function scheduleTimerAlert(alert: TimerAlert | null, sound: boolean): Promise<void> {
  if (!NATIVE) return;
  await quietly(async () => {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.cancel({ notifications: [{ id: TIMER_ID }] });
    if (!alert || alert.at <= Date.now() + 500) return;
    if (!(await notificationsAllowed(false))) return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TIMER_ID,
          title: alert.title,
          body: alert.body,
          schedule: { at: new Date(alert.at), allowWhileIdle: true },
          ...(sound ? { sound: "default" } : {}),
        },
      ],
    });
  });
}

/**
 * Training-day reminders as repeating notifications: one a week on each chosen day at the
 * chosen time. Replaces any set before; with null, turns them off. False when not allowed.
 */
export async function scheduleReminders(r: Reminders | null, minutes: number): Promise<boolean> {
  if (!NATIVE) return false;
  return (
    (await quietly(async () => {
      const { LocalNotifications } = await import("@capacitor/local-notifications");
      await LocalNotifications.cancel({ notifications: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ id: REMINDER_BASE + d })) });
      if (!r) return true;
      if (!(await notificationsAllowed(true))) return false;
      const [hour, minute] = r.time.split(":").map(Number) as [number, number];
      await LocalNotifications.schedule({
        notifications: r.days.map((d) => ({
          id: REMINDER_BASE + d,
          title: "Time to train",
          body: `Your ${minutes}-minute RepCurve session is ready.`,
          // Capacitor counts weekdays from Sunday = 1; ours from Sunday = 0.
          schedule: { on: { weekday: d + 1, hour, minute }, allowWhileIdle: true },
        })),
      });
      return true;
    })) ?? false
  );
}

// ---- Files and the share sheet ---------------------------------------------------------------

/**
 * Hands a file to the share sheet (Save to Files, AirDrop, Messages and so on). Text is written
 * as UTF-8, a Blob as its bytes. "shared" when the sheet closed after a choice, "cancelled" when
 * the person closed it, "failed" otherwise.
 */
export async function shareFile(name: string, data: string | Blob, title: string): Promise<"shared" | "cancelled" | "failed"> {
  if (!NATIVE) return "failed";
  try {
    const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
    const { Share } = await import("@capacitor/share");
    const written =
      typeof data === "string"
        ? await Filesystem.writeFile({ path: name, data, directory: Directory.Cache, encoding: Encoding.UTF8 })
        : await Filesystem.writeFile({ path: name, data: await base64(data), directory: Directory.Cache });
    await Share.share({ title, files: [written.uri] });
    return "shared";
  } catch (e) {
    // The share sheet rejects when it's closed without a choice.
    return /cancel/i.test(String((e as Error)?.message ?? e)) ? "cancelled" : "failed";
  }
}

function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

// ---- Screen, status bar, text size, rating ---------------------------------------------------

/** Keeps the screen on (or lets it sleep again). True when handled natively. */
export async function nativeKeepAwake(on: boolean): Promise<boolean> {
  if (!NATIVE) return false;
  return (
    (await quietly(async () => {
      const { KeepAwake } = await import("@capacitor-community/keep-awake");
      if (on) await KeepAwake.keepAwake();
      else await KeepAwake.allowSleep();
      return true;
    })) ?? false
  );
}

/** Status bar text in the colour that reads on the app's background. */
export async function nativeStatusBar(dark: boolean): Promise<void> {
  if (!NATIVE) return;
  await quietly(async () => {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    // Style.Dark is light text, for a dark background.
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
  });
}

/** Follows the iPhone's Text Size setting (Settings → Display & Brightness → Text Size). */
export async function followTextSize(): Promise<void> {
  if (!NATIVE) return;
  await quietly(async () => {
    const { TextZoom } = await import("@capacitor/text-zoom");
    const { value } = await TextZoom.getPreferred();
    // Larger sizes only up to a point: past 1.6× the session screen stops fitting a phone.
    await TextZoom.set({ value: Math.min(1.6, Math.max(0.85, value)) });
  });
}

/** Asks the App Store for a rating prompt. iOS decides whether it shows, at most a few times a year. */
export async function askForRating(): Promise<void> {
  if (!NATIVE) return;
  await quietly(async () => {
    const { InAppReview } = await import("@capacitor-community/in-app-review");
    await InAppReview.requestReview();
  });
}

/** Hides the launch screen once the first screen has drawn. */
export async function hideSplash(): Promise<void> {
  if (!NATIVE) return;
  await quietly(async () => {
    const { SplashScreen } = await import("@capacitor/splash-screen");
    await SplashScreen.hide({ fadeOutDuration: 200 });
  });
}

/** Calls back whenever the app goes to the background (true) or comes back (false). */
export function onBackground(fn: (background: boolean) => void): () => void {
  if (!NATIVE) return () => {};
  let off: (() => void) | null = null;
  let gone = false;
  void quietly(async () => {
    const { App } = await import("@capacitor/app");
    const a = await App.addListener("pause", () => fn(true));
    const b = await App.addListener("resume", () => fn(false));
    off = () => {
      void a.remove();
      void b.remove();
    };
    if (gone) off();
  });
  return () => {
    gone = true;
    off?.();
  };
}

// ---- The app's own Swift plugins (ios/App/App/Plugins) ---------------------------------------

interface RepCurveHealthPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  requestAccess(): Promise<{ granted: boolean }>;
  saveWorkout(o: { kind: "strength" | "walking" | "running" | "cycling" | "elliptical" | "rowing" | "stairs" | "jumpRope" | "mixedCardio" | "flexibility"; start: number; end: number; kcal: number | null }): Promise<void>;
  latestBodyWeight(): Promise<{ kg: number | null }>;
}

interface RepCurveSignInPlugin {
  apple(): Promise<{ token: string; nonce: string; code?: string }>;
  google(o: { clientId: string }): Promise<{ token: string; nonce: string }>;
}

interface RestActivityPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  /** Starts or updates the Lock Screen and Dynamic Island countdown. */
  show(o: { title: string; next: string; endsAt: number; startedAt: number; kind: string }): Promise<void>;
  end(): Promise<void>;
}

const registered = new Map<string, unknown>();

async function local<T>(name: string): Promise<T | null> {
  if (!NATIVE) return null;
  return quietly(async () => {
    const { registerPlugin, Capacitor } = await import("@capacitor/core");
    if (!Capacitor.isPluginAvailable(name)) return null;
    // Register once: Capacitor refuses a second registerPlugin for the same name.
    if (!registered.has(name)) registered.set(name, notThenable(registerPlugin<object>(name)));
    return registered.get(name) as T;
  });
}

/**
 * Capacitor's plugin object answers every property with a native method, `then` included, so
 * returning it from an async function makes `await` call a native "then" that doesn't exist and
 * the promise never settles. Hiding `then` makes it a plain value to `await`.
 */
export function notThenable<T extends object>(plugin: T): T {
  return new Proxy(plugin, { get: (target, prop, receiver) => (prop === "then" ? undefined : Reflect.get(target, prop, receiver)) });
}

export async function health(): Promise<RepCurveHealthPlugin | null> {
  return local<RepCurveHealthPlugin>("RepCurveHealth");
}

/** Apple's and Google's sign-in. Its calls reject when the person cancels (platform/providerSignIn.ts). */
export const signInPlugin = (): Promise<RepCurveSignInPlugin | null> => local<RepCurveSignInPlugin>("RepCurveSignIn");

/** The Lock Screen / Dynamic Island countdown, when the widget extension is installed. */
export async function restActivity(alert: (TimerAlert & { startedAt: number; kind: string }) | null): Promise<void> {
  const p = await local<RestActivityPlugin>("RestActivity");
  if (!p) return;
  await quietly(async () => {
    if (!alert || alert.at <= Date.now()) await p.end();
    else await p.show({ title: alert.title, next: alert.body, endsAt: alert.at, startedAt: alert.startedAt, kind: alert.kind });
  });
}

// ---- RepCurve Pro (StoreKit 2, the app's own Swift plugin) -----------------------------------

export interface StoreProduct {
  found: boolean;
  id?: string;
  displayName?: string;
  /** Localized by the App Store, e.g. "$4.99" or "4,99 €". */
  displayPrice?: string;
  periodUnit?: "day" | "week" | "month" | "year";
  periodValue?: number;
  /** Whether this Apple Account can still have the free trial (one per account, ever). */
  trialEligible?: boolean;
  trialDays?: number;
}

export interface StoreStatus {
  active: boolean;
  productId?: string;
  /** "trial": the free weeks; "code": an offer code; "paid": a normal paid month. */
  offer?: "trial" | "code" | "paid";
  /** When the current period ends, in ms. */
  expiresAt?: number;
  willRenew?: boolean;
}

export interface RepCurveStorePlugin {
  product(): Promise<StoreProduct>;
  status(): Promise<StoreStatus>;
  purchase(): Promise<{ outcome: "purchased" | "pending" | "cancelled" | "failed" | "unavailable"; status?: StoreStatus }>;
  restore(): Promise<StoreStatus>;
  redeemCode(): Promise<void>;
  manage(): Promise<{ shown: boolean }>;
  addListener(event: "statusChanged", fn: (s: StoreStatus) => void): Promise<{ remove: () => Promise<void> }>;
}

/** The subscription plugin, in the App Store app only. */
export async function storeKit(): Promise<RepCurveStorePlugin | null> {
  return local<RepCurveStorePlugin>("RepCurveStore");
}
