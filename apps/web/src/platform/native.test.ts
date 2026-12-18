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
