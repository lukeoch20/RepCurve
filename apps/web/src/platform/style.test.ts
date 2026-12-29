import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { FAMILIES, keepLooks, keptLooks, LOOKS, saveStyle, STYLES, versionLike, type StyleId } from "./style";

/** Custom properties per selector in a stylesheet (later rules win, as in the browser). */
function tokens(file: string): Map<string, Record<string, string>> {
  const css = readFileSync(new URL(`../${file}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const out = new Map<string, Record<string, string>>();
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const props: Record<string, string> = {};
    for (const [, name, value] of body!.matchAll(/(--[a-z-]+)\s*:\s*([^;]+);/g)) props[name!] = value!.trim();
    const key = selector!.trim();
    out.set(key, { ...out.get(key), ...props });
  }
  return out;
}

/** The tokens a fixed version ends up with, cascading the base sheet and the look's own as the app loads them. */
function resolved(id: Exclude<StyleId, "classic">): Record<string, string> {
  const [family, theme] = id.split("-") as [string, "light" | "dark"];
  const base = tokens("styles.css");
  const layers = [base.get(":root"), theme === "dark" ? base.get(':root[data-theme="dark"]') : undefined];
  if (family !== "classic") {
    const own = tokens(`${family}.css`);
    layers.push(own.get(`:root[data-style="${family}"]`), theme === "dark" ? own.get(`:root[data-style="${family}"][data-theme="dark"]`) : undefined);
  }
  return Object.assign({}, ...layers.filter(Boolean));
}

describe("what the app knows of each look", () => {
  const fixed = STYLES.map((s) => s.id).filter((id): id is Exclude<StyleId, "classic"> => id !== "classic");

  it("has the page colour each version's stylesheet has", () => {
    for (const id of fixed) expect(`${id} ${LOOKS[id].bg}`).toBe(`${id} ${resolved(id)["--bg"]}`);
  });

  it("shows swatches in the look's own colours", () => {
    for (const f of FAMILIES) {
      const t = resolved(f.light as Exclude<StyleId, "classic">);
      expect(f.swatches, f.name).toEqual([t["--gold"], t["--accent"], t["--chrome"]]);
    }
  });
});

describe("looks kept on this device", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as Storage;
  });

  it("keep the style in use when looks became rewards, recorded once", () => {
    store.set("repcurve.style", "pixel-dark");
    expect([...keptLooks()]).toEqual(["pixel"]);
    // Recorded: a later change of style doesn't move it.
    store.set("repcurve.style", "bluebird-light");
    expect([...keptLooks()]).toEqual(["pixel"]);
  });

  it("start with the default for someone who never chose a style", () => {
    expect([...keptLooks()]).toEqual(["bluebird"]);
  });

  it("add every look used or earned, and never drop one", () => {
    store.set("repcurve.style", "gold-light");
    saveStyle("forge-dark");
    keepLooks(["diamond"]);
    expect([...keptLooks()].sort()).toEqual(["diamond", "forge", "gold"]);
  });

  it("survive a garbled entry", () => {
    store.set("repcurve.looks-kept", '["forge","nope",3]');
    expect([...keptLooks()]).toEqual(["forge"]);
  });
});

describe("trying a look", () => {
  const forge = FAMILIES.find((f) => f.id === "forge")!;
  it("keeps light or dark as now", () => {
    expect(versionLike(forge, "bluebird-dark", false)).toBe("forge-dark");
    expect(versionLike(forge, "pixel-light", true)).toBe("forge-light");
    expect(versionLike(forge, "classic", true)).toBe("forge-dark");
    expect(versionLike(forge, "classic", false)).toBe("forge-light");
  });
});

describe("the list of looks", () => {
  it("starts with the two free ones", () => {
    expect(FAMILIES.slice(0, 2).map((f) => f.id)).toEqual(["bluebird", "classic"]);
  });
});
