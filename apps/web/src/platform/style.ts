import { nativeStatusBar } from "./native";
import { storageKey } from "./channel";

/**
 * The app's look, from the "Fieldhouse collection" design. The ids are the names the looks had before
 * it (bluebird, classic, forge, pixel, gold, diamond): they're saved on phones and tie looks to the
 * badges that earn them, so they stay. Fieldhouse is the default. Each look comes light or dark, and
 * Clubhouse can also follow the phone's mode. Per device, like the tips, so it applies before anything loads.
 */
export type StyleId =
  | "bluebird-light"
  | "bluebird-dark"
  | "forge-light"
  | "forge-dark"
  | "pixel-light"
  | "pixel-dark"
  | "gold-light"
  | "gold-dark"
  | "diamond-light"
  | "diamond-dark"
  | "classic-light"
  | "classic-dark"
  | "classic";

export const DEFAULT_STYLE: StyleId = "bluebird-light";

/** A look and its versions. Settings lists the looks, and light or dark apart from them. */
export interface StyleFamily {
  id: "bluebird" | "forge" | "pixel" | "gold" | "diamond" | "classic";
  name: string;
  /** What it was called before the redesign, so someone who had it can find it. */
  was: string;
  /** Its gold, accent and header colours, light version (style.test.ts checks them against the stylesheets). */
  swatches: readonly [string, string, string];
  light: StyleId;
  dark: StyleId;
  /** A version that follows the phone's light or dark mode. */
  auto?: StyleId;
}

export const FAMILIES: readonly StyleFamily[] = [
  { id: "bluebird", name: "Fieldhouse", was: "Bluebird", swatches: ["#ffbd21", "#bb3322", "#142e40"], light: "bluebird-light", dark: "bluebird-dark" },
  { id: "classic", name: "Clubhouse", was: "Classic", swatches: ["#c5dbc1", "#215849", "#22392f"], light: "classic-light", dark: "classic-dark", auto: "classic" },
  { id: "forge", name: "Foundry", was: "Fired Forge", swatches: ["#ffab61", "#9f3918", "#312621"], light: "forge-light", dark: "forge-dark" },
  { id: "pixel", name: "Arcade", was: "Pixel Press", swatches: ["#9fe8dc", "#573499", "#24213d"], light: "pixel-light", dark: "pixel-dark" },
  { id: "gold", name: "Gold Cup", was: "Gold Plated", swatches: ["#efc264", "#735017", "#30261c"], light: "gold-light", dark: "gold-dark" },
  { id: "diamond", name: "Diamond", was: "Cut Like a Diamond", swatches: ["#bfd9e9", "#31556f", "#10283e"], light: "diamond-light", dark: "diamond-dark" },
];

/** Every look-and-version, named for where one name is needed. */
export const STYLES: readonly { id: StyleId; name: string }[] = FAMILIES.flatMap((f) => [
  { id: f.light, name: `${f.name} light` },
  { id: f.dark, name: `${f.name} dark` },
  ...(f.auto ? [{ id: f.auto, name: `${f.name}, matching the phone` }] : []),
]);

export const familyOf = (id: StyleId): StyleFamily => FAMILIES.find((f) => f.light === id || f.dark === id || f.auto === id)!;

const KEY = storageKey("style");

const isStyle = (v: unknown): v is StyleId => STYLES.some((s) => s.id === v);

export function loadStyle(): StyleId {
  try {
    const v = localStorage.getItem(KEY);
    if (isStyle(v)) return v;
  } catch {
    // unreadable: use the default
  }
  return defaultStyle();
}

/** Whether the person has picked a look; until they do, the default follows the phone's light or dark setting. */
export function styleChosen(): boolean {
  try {
    return isStyle(localStorage.getItem(KEY));
  } catch {
    return false;
  }
}

/** The default look in the version that matches the phone: Fieldhouse dark when the phone is in dark mode. */
export function defaultStyle(): StyleId {
  const dark = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches === true;
  return dark ? "bluebird-dark" : DEFAULT_STYLE;
}

export function saveStyle(id: StyleId): void {
  // Before the first change, so the look in use until now is kept.
  keepLooks([familyOf(id).id]);
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // per-device convenience only
  }
}

/** A look, light and dark together. */
export type LookId = StyleFamily["id"];

const KEPT_KEY = storageKey("looks-kept");
const isLook = (v: unknown): v is LookId => FAMILIES.some((f) => f.id === v);

/**
 * Looks this device keeps open whatever the badges say: the one in use when looks became
 * rewards (recorded the first time this is read), and every look used or earned here since,
 * so a look never locks again.
 */
export function keptLooks(): Set<LookId> {
  try {
    const raw = localStorage.getItem(KEPT_KEY);
    if (raw !== null) {
      const v: unknown = JSON.parse(raw);
      return new Set(Array.isArray(v) ? v.filter(isLook) : []);
    }
    const first = new Set([familyOf(loadStyle()).id]);
    localStorage.setItem(KEPT_KEY, JSON.stringify([...first]));
    return first;
  } catch {
    return new Set([familyOf(loadStyle()).id]);
  }
}

/** Keeps looks open on this device for good. */
export function keepLooks(ids: Iterable<LookId>): void {
  const kept = keptLooks();
  const before = kept.size;
  for (const id of ids) kept.add(id);
  if (kept.size === before) return;
  try {
    localStorage.setItem(KEPT_KEY, JSON.stringify([...kept]));
  } catch {
    // per-device convenience only
  }
}

/** A look's version that matches the one in use now: dark if that's dark (or Clubhouse matching a dark phone), else light. */
export function versionLike(f: StyleFamily, current: StyleId, phoneDark: boolean): StyleId {
  const dark = current === "classic" ? phoneDark : LOOKS[current].theme === "dark";
  return dark ? f.dark : f.light;
}

/** Each fixed version: its data-style name (none for Clubhouse), light or dark, and its page colour for the browser's toolbar. */
export const LOOKS: Record<Exclude<StyleId, "classic">, { style: string | null; theme: "light" | "dark"; bg: string }> = {
  "bluebird-light": { style: "bluebird", theme: "light", bg: "#fcf5e5" },
  "bluebird-dark": { style: "bluebird", theme: "dark", bg: "#101f2b" },
  "forge-light": { style: "forge", theme: "light", bg: "#f7eee4" },
  "forge-dark": { style: "forge", theme: "dark", bg: "#281e1a" },
  "pixel-light": { style: "pixel", theme: "light", bg: "#f4edff" },
  "pixel-dark": { style: "pixel", theme: "dark", bg: "#201b35" },
  "gold-light": { style: "gold", theme: "light", bg: "#faf3e0" },
  "gold-dark": { style: "gold", theme: "dark", bg: "#221f1b" },
  "diamond-light": { style: "diamond", theme: "light", bg: "#eaf0f4" },
  "diamond-dark": { style: "diamond", theme: "dark", bg: "#111e28" },
  "classic-light": { style: null, theme: "light", bg: "#f6f3e6" },
  "classic-dark": { style: null, theme: "dark", bg: "#102820" },
};
/** Clubhouse matching the phone. */
const CLASSIC_BG = { light: "#f6f3e6", dark: "#102820" } as const;

/** Puts a style on the page: data-style picks the look, data-theme pins light or dark. */
export function applyStyle(id: StyleId, doc: Document = document): void {
  const root = doc.documentElement;
  const look = id === "classic" ? null : LOOKS[id];
  if (look) {
    if (look.style) root.dataset["style"] = look.style;
    else delete root.dataset["style"];
    root.dataset["theme"] = look.theme;
  } else {
    delete root.dataset["style"];
    delete root.dataset["theme"];
  }
  const phoneDark = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches === true;
  void nativeStatusBar(look ? look.theme === "dark" : phoneDark);
  for (const meta of doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = look ? look.bg : CLASSIC_BG[meta.media.includes("dark") ? "dark" : "light"];
  }
}
