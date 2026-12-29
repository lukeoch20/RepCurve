import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { CLOUD } from "./cloudConfig";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("only public keys are in the app", () => {
  for (const c of Object.values(CLOUD)) {
    if (!c) continue;
    expect(c.url).toMatch(/^https:\/\/[a-z0-9.-]+$/);
    expect(c.key).not.toMatch(/^sb_secret_/);
    if (c.key.startsWith("ey")) expect(Buffer.from(c.key.split(".")[1]!, "base64url").toString()).toContain('"anon"');
  }
});

test("the real app has accounts only once its privacy policy and manifest say so", () => {
  if (!CLOUD.main) return;
  expect(read("public/privacy.html")).not.toMatch(/has no account/);
  expect(read("ios/App/App/PrivacyInfo.xcprivacy")).toContain("NSPrivacyCollectedDataTypeHealth");
});
