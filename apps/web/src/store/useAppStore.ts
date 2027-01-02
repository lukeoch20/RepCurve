import React, { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { migrateData, savedByNewerVersion } from "../model/migrate";
import { DATA_VERSION, EMPTY_DATA, type AppData, type Core } from "../model/types";
import { logCrash } from "../platform/crashLog";
import { scheduleReminders } from "../platform/native";
import { IS_NATIVE } from "../platform/runtime";
import { loadMobilitySession, saveMobilitySession } from "../platform/mobilitySession";
import { isStorageFull, memoryPersistence, openPersistence, STORAGE_FULL, type Damage, type Loaded, type Persistence, type StorageKind } from "./persistence";
import { INITIAL, safeReducer, type Action, type AppState } from "./reducer";

/** Shown when a tap or timer step failed inside the app; nothing was changed. */
export const ACTION_FAILED = "That didn't work, so nothing was changed. Try again, or reload the app if it keeps happening.";

export interface AppStore extends AppState {
  dispatch: (a: Action) => void;
  storage: StorageKind | null;
  saveError: string | null;
  clearSaveError: () => void;
  /** An action failed and changed nothing (ACTION_FAILED), until dismissed. */
  actionError: string | null;
  clearActionError: () => void;
  /** Data isn't going where the user expects (memory only, or device instead of account). */
  storageWarning: string | null;
  /** The saved setup is there but can't be read: what's left of it, until it's replaced. */
  damagedCore: { text: string | null } | null;
  /** One-off notice, e.g. data reloaded after a change on another device. */
  notice: string | null;
  clearNotice: () => void;
  /** Replace all data (import or reset) and wait for it to be saved. */
  replaceAll: (data: AppData) => Promise<void>;
}

export function useAppStore(): AppStore {
  const [state, dispatch] = useReducer(safeReducer, INITIAL);
  const [storage, setStorage] = useState<StorageKind | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [damageWarning, setDamageWarning] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [damagedCore, setDamagedCore] = useState<{ text: string | null } | null>(null);
  const persistence = useRef<Persistence | null>(null);
  const saved = useRef<AppData>(EMPTY_DATA);
  const current = useRef<AppData>(EMPTY_DATA);
  current.current = state.data;
  /**
   * True once a mobility session kept on this device has been read back, so the first save can't
   * wipe it. Stays false when the saved data couldn't be opened: the session waits for a reload.
   */
  const mobilityRead = useRef(false);

  /** Bring loaded data up to date, noting anything saved that couldn't be read. */
  const take = useCallback((raw: Loaded): AppData => {
    const data = withoutFinished(migrateData(raw));
    // Readable as a file but not as a setup (migrate gave up on it) counts as damaged too.
    const damage: Damage = { ...raw.damage };
    if (raw.core && !data.core) damage.core = { text: JSON.stringify(raw.core) };
    setDamagedCore(damage.core ?? null);
    setDamageWarning(damageMessage(damage));
    return data;
  }, []);

  // An action threw and changed nothing: keep a note of it on the device and say so.
  useEffect(() => {
    const f = state.failure;
    if (!f) return;
    console.error(`RepCurve couldn't do "${f.action}"`, f.error);
    logCrash(`action: ${f.action}`, f.error, f.at);
    setActionError(ACTION_FAILED);
  }, [state.failure]);

  /** Load from storage again and show it, e.g. after another device saved. */
  const reload = useCallback(async (message?: string) => {
    const p = persistence.current;
    if (!p) return;
    const data = take(await p.load());
    saved.current = data;
    dispatch({ type: "loaded", data });
    if (message) setNotice(message);
  }, [take]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let p: Persistence;
      let data: AppData;
      let behind = false;
      let opened = true;
      try {
        p = await openPersistence();
        const raw = await p.load();
        data = take(raw);
        behind = storedVersionBehind(raw);
      } catch {
        opened = false;
        p = memoryPersistence("Couldn't open your saved data, so changes this visit won't be kept. Reload to try again.");
        data = EMPTY_DATA;
      }
      if (cancelled) return;
      p.onError(setSaveError);
      p.onConflict(() => {
        void reload(
          p.kind === "device"
            ? "RepCurve is open in another tab or window too, and that copy saved first, so its latest version is loaded here."
            : "Your training was updated on another device, so the latest version is loaded here.",
        ).catch(() => {});
      });
      persistence.current = p;
      saved.current = data;
      // Saved by an older version: write the setup back once at this version, so an older copy of
      // the app open elsewhere sees it and warns, instead of misreading newer data (added sets).
      if (behind && data.core) p.saveCore(data.core);
      setStorage(p.kind);
      setStorageWarning(
        p.warning ??
          (savedByNewerVersion(data.core)
            ? "Your data was saved by a newer version of RepCurve. Update in Settings when you can: this version keeps everything, but can't use the newest parts."
            : null),
      );
      dispatch({ type: "loaded", data });
      dispatch({ type: "mobilityRestore", saved: opened ? loadMobilitySession() : null, now: Date.now() });
      mobilityRead.current = opened;
    })();
    return () => {
      cancelled = true;
    };
  }, [reload, take]);

  // A mobility session under way is kept on this device, so a reload picks it up where it was.
  useEffect(() => {
    if (state.ready && mobilityRead.current) saveMobilitySession(state.mobility);
  }, [state.mobility, state.ready]);

  // Save whatever changed since the last save.
  useEffect(() => {
    const p = persistence.current;
    if (!state.ready || !p) return;
    const prev = saved.current;
    const cur = state.data;
    if (cur.core !== prev.core) p.saveCore(cur.core);
    if (damagedCore && cur.core) {
      // Set up again: a workout left from the lost setup doesn't belong to the new one.
      if (!cur.active) p.saveActive(null);
      setDamagedCore(null);
    }
    if (cur.active !== prev.active) p.saveActive(cur.active);
    if (cur.history !== prev.history) {
      const before = new Map(prev.history.map((r) => [r.id, r]));
      for (const r of cur.history) if (before.get(r.id) !== r) p.saveRecord(r);
    }
    saved.current = cur;
  }, [state.data, state.ready, damagedCore]);

  // A year on, the age goes up: checked whenever a setup is loaded and when the app comes back.
  // Not during a workout, so the plan under way stays as it is.
  useEffect(() => {
    if (!state.ready || !state.data.core || state.data.active) return;
    const check = () => {
      if (document.visibilityState === "visible") dispatch({ type: "age", now: Date.now() });
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [state.ready, state.data.core, state.data.active]);

  // Push pending writes out when the app is hidden (phone locked, app switched), and pick
  // up changes from another device when it comes back, unless a session is under way here.
  useEffect(() => {
    const onVisibility = () => {
      const p = persistence.current;
      if (!p) return;
      if (document.visibilityState === "hidden") {
        void p.flush();
        return;
      }
      if (current.current.active) return;
      void p
        .changedElsewhere()
        .then((changed) =>
          changed && !current.current.active ? reload(p.kind === "device" ? "Loaded the latest from RepCurve's other open window." : "Loaded the latest from your other device.") : undefined,
        )
        .catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [reload]);

  const replaceAll = useCallback(
    async (data: AppData) => {
      const p = persistence.current;
      if (!p) return;
      try {
        await p.replaceAll(data);
      } catch (e) {
        if (isStorageFull(e)) setSaveError(STORAGE_FULL);
        throw e;
      } finally {
        // Show what storage actually holds, whether or not every write landed.
        await reload().catch(() => {
          saved.current = data;
          dispatch({ type: "loaded", data });
        });
      }
      // The iPhone holds the reminders itself, so they follow what was restored, or go with a reset.
      if (IS_NATIVE && !(await syncReminders(saved.current.core))) {
        dispatch({ type: "settings", settings: {}, drop: ["reminders"] });
        setNotice("Notifications are off for RepCurve, so the reminders in that backup aren't on. Allow them in the iPhone's Settings, then turn reminders on again here.");
      }
    },
    [reload],
  );

  return {
    ...state,
    dispatch,
    storage,
    saveError,
    clearSaveError: () => setSaveError(null),
    actionError,
    clearActionError: () => setActionError(null),
    storageWarning: storageWarning ?? damageWarning,
    damagedCore,
    notice,
    clearNotice: () => setNotice(null),
    replaceAll,
  };
}

/** Re-render on an interval while `active` is true; returns the current time. */
export function useNow(active: boolean, intervalMs = 250): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    const onVis = () => setNow(Date.now());
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [active, intervalMs]);
  return now;
}

export const StoreContext = React.createContext<AppStore | null>(null);

export function useStore(): AppStore {
  const s = React.useContext(StoreContext);
  if (!s) throw new Error("StoreContext missing");
  return s;
}

/**
 * A workout still under way although it's in the history: the app closed while finishing it. Counted
 * already, it's done; not counted yet, it's put back so finishing it again counts it once.
 */
export function withoutFinished(data: AppData): AppData {
  const { core, active, history } = data;
  if (!core || !active || !history.some((r) => r.id === active.id)) return data;
  return core.nextIndex > active.index ? { ...data, active: null } : { ...data, history: history.filter((r) => r.id !== active.id) };
}

/** Training-day notifications to match the settings just loaded, or the setting off when they're not allowed. */
export async function syncReminders(core: Core | null, schedule = scheduleReminders): Promise<boolean> {
  const r = core?.settings.reminders ?? null;
  return (await schedule(r, core?.profile.minutesPerSession ?? 0)) || r === null;
}

/** What to say about workouts that couldn't be read. A lost setup gets its own screen. */
export function damageMessage(d: Damage): string | null {
  if (d.sessions) return "Some of your past workouts couldn't be read, so they're missing here. If you have a backup, restore it in Settings.";
  if (d.active && !d.core) return "The workout you had under way couldn't be read, so it's gone. Your plan and finished workouts are still here.";
  return null;
}

/** Whether stored data was last saved by an older version than this one. */
function storedVersionBehind(raw: unknown): boolean {
  if (typeof raw !== "object" || raw === null) return false;
  const core = (raw as { core?: unknown }).core;
  if (typeof core !== "object" || core === null) return false;
  const v = (core as { version?: unknown }).version;
  return typeof v !== "number" || v < DATA_VERSION;
}
