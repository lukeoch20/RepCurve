import { useEffect, useState } from "react";
import { nextAlert } from "../model/alerts";
import type { ActiveSession } from "../model/types";
import { onBackground, restActivity, scheduleTimerAlert } from "../platform/native";
import { IS_NATIVE } from "../platform/runtime";

/**
 * In the App Store app, a running rest, switch or cardio segment keeps reaching the person when
 * the phone is locked or they're in another app: a notification (with sound, if beeps are on)
 * when it ends, and a live countdown on the Lock Screen and in the Dynamic Island.
 * In the foreground the app's own beep and buzz do the job, so no notification is left pending.
 */
export function useNativeTimerAlerts(active: ActiveSession | null, sound: boolean): void {
  const [background, setBackground] = useState(false);
  useEffect(() => {
    if (!IS_NATIVE) return;
    const onVis = () => setBackground(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVis);
    const off = onBackground(setBackground);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      off();
    };
  }, []);

  const alert = IS_NATIVE ? nextAlert(active, Date.now()) : null;
  const key = alert ? `${alert.kind}|${alert.at}|${alert.title}|${alert.body}` : "";

  // The Lock Screen countdown follows the timer whether or not the app is in front.
  useEffect(() => {
    if (!IS_NATIVE) return;
    void restActivity(alert ? { at: alert.at, title: alert.title, body: alert.body, startedAt: alert.startedAt, kind: alert.kind } : null);
    // `key` carries everything the alert says.
  }, [key]);

  useEffect(() => {
    if (!IS_NATIVE) return;
    void scheduleTimerAlert(background && alert ? { at: alert.at, title: alert.title, body: alert.body } : null, sound);
  }, [key, background, sound]);
}
