import React, { useEffect, useMemo, useRef, useState } from "react";
import type { AppData } from "../model/types";
import { markBackedUp } from "../platform/backupReminder";
import { storageKey } from "../platform/channel";
import { cloudConfig } from "../platform/cloudConfig";
import { keepSafetyCopy } from "../platform/safetyCopy";
import type { AppStore } from "../store/useAppStore";
import { supabaseApi, type CloudApi } from "./api";
import { CloudSync, NO_LINK, type CloudState, type Link } from "./sync";

export interface Account {
  api: CloudApi;
  sync: CloudSync;
  state: CloudState;
}

const KEY = storageKey("account");
function readLink(): Link {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? "null") as (Link & { username?: string | null }) | null;
    if (!l || typeof l !== "object") return NO_LINK;
    // Until January 2027 people agreed while picking a username, which was kept here instead.
    const { username, ...link } = l;
    return { ...NO_LINK, ...link, agreed: link.agreed ?? (!!username || !!link.base) };
  } catch {
    return NO_LINK;
  }
}
function writeLink(l: Link): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    // Without it the next launch asks to sign in again; the training itself isn't kept here.
  }
}

/** The person's account and its copy of their training, or null in a build without accounts. */
export function useAccount(store: AppStore): Account | null {
  const latest = useRef(store);
  latest.current = store;
  const [state, setState] = useState<CloudState | null>(null);
  const made = useMemo(() => {
    const config = cloudConfig();
    if (!config) return null;
    const api = supabaseApi(config);
    const local = (): AppData | null => {
      const s = latest.current;
      return s.ready && s.storage === "device" ? s.data : null;
    };
    const sync = new CloudSync(
      {
        api,
        local,
        busy: () => latest.current.data.active !== null || latest.current.mobility !== null || latest.current.finished !== null,
        replaceLocal: async (data, undo) => {
          if (undo) await keepSafetyCopy(latest.current.data, Date.now());
          await latest.current.replaceAll(data);
        },
        saveLink: writeLink,
        changed: setState,
        copied: markBackedUp,
        now: Date.now,
      },
      readLink(),
    );
    return { api, sync };
  }, []);

  const ready = store.ready && store.storage === "device";
  const sync = made?.sync;
  const hadCore = useRef(false);
  useEffect(() => {
    if (!sync || !ready) return;
    const has = store.data.core !== null;
    // Everything here was deleted. Signing out keeps the account from bringing it straight back.
    if (hadCore.current && !has) void sync.signOut();
    // The first look after opening goes straight away; changes wait for each other.
    else sync.soon(hadCore.current ? undefined : 0);
    hadCore.current = has;
  }, [sync, ready, store.data.core, store.data.history, store.data.active === null, store.mobility === null, store.finished === null]);

  // Leaving the app sends what's waiting; coming back, or back online, looks again.
  useEffect(() => {
    if (!sync) return;
    const go = () => void sync.now();
    document.addEventListener("visibilitychange", go);
    window.addEventListener("online", go);
    return () => {
      document.removeEventListener("visibilitychange", go);
      window.removeEventListener("online", go);
    };
  }, [sync]);

  return useMemo(() => (made ? { ...made, state: state ?? made.sync.state } : null), [made, state]);
}

export const AccountContext = React.createContext<Account | null>(null);
export const useAccountInfo = (): Account | null => React.useContext(AccountContext);
