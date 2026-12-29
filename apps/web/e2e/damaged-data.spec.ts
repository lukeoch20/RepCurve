import { expect, test, type Page } from "@playwright/test";
import { onboard } from "./helpers";

/** Break the saved setup in this browser's storage, leaving the rest of it alone. */
async function breakSetup(page: Page) {
  await page.evaluate(async () => {
    for (const { name } of await indexedDB.databases()) {
      if (!name || name.endsWith("-safety")) continue;
      const db = await new Promise<IDBDatabase>((ok, no) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => ok(r.result);
        r.onerror = () => no(r.error);
      });
      if (db.objectStoreNames.contains("data")) {
        await new Promise<void>((ok) => {
          const t = db.transaction("data", "readwrite");
          t.objectStore("data").put({ version: 1, profile: "?" }, "core");
          t.oncomplete = () => ok();
        });
      }
      db.close();
    }
  });
  await page.reload();
}

test("a setup that can't be read is named instead of starting over, and setting up again asks first", async ({ page }) => {
  await onboard(page);
  await expect(page.getByText(/^Session 1\b/).first()).toBeVisible();
  await breakSetup(page);
  await expect(page.getByRole("heading", { name: "RepCurve can't read your saved plan" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Set up my plan" })).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "RepCurve can't read your saved plan" })).toBeVisible();
  await page.getByRole("button", { name: "Set up again" }).click();
  await expect(page.getByText("Set up a new plan?")).toBeVisible();
  await page.getByRole("button", { name: "Set up again" }).click();
  await expect(page.getByRole("button", { name: "Set up my plan" })).toBeVisible();
});
