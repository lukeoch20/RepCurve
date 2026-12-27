import { describe, expect, it } from "vitest";
import { notThenable } from "./native";

describe("notThenable", () => {
  it("lets a Capacitor-style plugin proxy be returned from an async function", async () => {
    // Like Capacitor's registerPlugin result: every property, `then` too, is a method.
    const plugin = new Proxy({} as Record<string, unknown>, { get: (_t, prop) => (...args: unknown[]) => Promise.resolve({ prop, args }) });
    const wrapped = notThenable(plugin);
    const got = await (async () => wrapped)();
    expect(got).toBe(wrapped);
    expect(await (got["status"] as () => Promise<{ prop: string }>)()).toEqual({ prop: "status", args: [] });
  });
});

describe("the iOS app's root view controller", () => {
  it("is MainViewController, which registers RepCurve's own Swift plugins", async () => {
    const { readFileSync } = await import("node:fs");
    const dir = new URL("../../ios/App/App/", import.meta.url);
    const scene = readFileSync(new URL("SceneDelegate.swift", dir), "utf8");
    const main = readFileSync(new URL("MainViewController.swift", dir), "utf8");
    expect(scene).toMatch(/rootViewController = MainViewController\(\)/);
    for (const plugin of ["RepCurveHealthPlugin", "RestActivityPlugin", "RepCurveStorePlugin"]) {
      expect(main).toContain(`registerPluginInstance(${plugin}())`);
    }
  });
});
