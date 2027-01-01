/**
 * Asking Apple or Google who the person is, through the app's own Swift plugin
 * (ios/App/App/Plugins/RepCurveSignInPlugin.swift). iPhone app only: in a browser, both would need a
 * separate setup and a secret that has to be renewed, so the web app signs in by emailed code.
 */
import { cloudConfig } from "./cloudConfig";
import { signInPlugin } from "./native";
import { IS_NATIVE } from "./runtime";

export type Provider = "apple" | "google";
/** `token` proves who it is, `nonce` that it was made for this request. `code`, from Apple, ends the app's access. */
export interface Proof {
  token: string;
  nonce: string;
  code?: string;
}

/** The providers this build can offer, in the order they're shown. */
export function providers(): Provider[] {
  const c = cloudConfig();
  if (!c || (!IS_NATIVE && !c.pretend)) return [];
  return [...(c.apple ? (["apple"] as const) : []), ...(c.google ? (["google"] as const) : [])];
}

/** Rejects with "cancelled" (the person closed it), "offline" or "failed" as the error's `code`. */
export async function askProvider(p: Provider): Promise<Proof> {
  const c = cloudConfig();
  if (!IS_NATIVE && c?.pretend) {
    if (c.pretend === "cancelled") throw Object.assign(new Error("pretend"), { code: "cancelled" });
    return { token: `pretend-${p}`, nonce: "pretend", ...(p === "apple" ? { code: "pretend-code" } : {}) };
  }
  const plugin = await signInPlugin();
  if (!plugin) throw Object.assign(new Error("not in this app"), { code: "failed" });
  return p === "apple" ? plugin.apple() : plugin.google({ clientId: c?.google ?? "" });
}
