import { expect, test, type Page } from "@playwright/test";
import { onboard } from "./helpers";

/**
 * Restoring a backup, the cases that matter when moving to a new phone (RC-06): the same
 * backup twice, a damaged one, an older one, a very large one, and undoing a restore.
 */
async function finishOneWorkout(page: Page) {
  await page.getByRole("button", { name: "Start session" }).click();
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await page.getByRole("button", { name: "Done" }).click();
}
async function exportBackup(page: Page): Promise<Record<string, unknown> & { history: Record<string, unknown>[] }> {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export backup" }).click()]);
  const text = await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8"));
  return JSON.parse(text);
}
const importFile = (page: Page, text: string) =>
  page.locator('input[type="file"][accept*="json"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(text) });
const sessionsStat = async (page: Page) => {
  await page.getByRole("button", { name: "Progress" }).click();
  const n = await page.locator(".stat").filter({ hasText: "sessions" }).locator("b").innerText();
  await page.getByRole("button", { name: "Settings" }).click();
  return Number(n.replace(/,/g, ""));
};

test("restores are previewed, refused when damaged, survive a large history and can be undone", async ({ page }) => {
  await onboard(page);
  await finishOneWorkout(page);
  await page.getByRole("button", { name: "Settings" }).click();
  const backup = await exportBackup(page);
  expect(backup.history).toHaveLength(1);
  const confirm = page.locator(".banner").filter({ hasText: "Replace everything with this backup?" });

  // The same backup again: the preview says nothing would change.
  await importFile(page, JSON.stringify(backup));
  await expect(confirm).toContainText("1 session,");
  await expect(confirm).toContainText("the same as what's here now");
  await confirm.getByRole("button", { name: "Cancel" }).click();

  // Damaged: refused with a reason, and nothing changes.
  await importFile(page, JSON.stringify({ ...backup, history: 5 }));
  await expect(page.getByRole("status").filter({ hasText: "session history is damaged" })).toBeVisible();
  await importFile(page, '{"format":"repcurve-backup", "core": {');
  await expect(page.getByRole("status").filter({ hasText: "isn't valid JSON" })).toBeVisible();
  expect(await sessionsStat(page)).toBe(1);

  // Large: 2,000 sessions restore and load.
  const one = backup.history[0]!;
  const big = { ...backup, history: Array.from({ length: 2000 }, (_, i) => ({ ...one, id: `big-${i}`, index: i, finishedAt: (one.finishedAt as number) - (2000 - i) * 86_400_000, startedAt: (one.startedAt as number) - (2000 - i) * 86_400_000 })) };
  await importFile(page, JSON.stringify(big));
  await expect(confirm).toContainText("2000 sessions");
  await expect(confirm).toContainText("1 session here isn't in this backup");
  await confirm.getByRole("button", { name: "Replace" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Backup restored" })).toBeVisible();
  expect(await sessionsStat(page)).toBe(2000);

  // Undo brings back exactly what was there.
  await page.getByRole("button", { name: "Undo restore" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Restore undone" })).toBeVisible();
  expect(await sessionsStat(page)).toBe(1);

  // Reload: the undone state is what's saved.
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  expect(await sessionsStat(page)).toBe(1);

  // Deleting everything also deletes the copy kept for undo.
  await importFile(page, JSON.stringify({ ...backup, history: [] }));
  await confirm.getByRole("button", { name: "Replace" }).click();
  await expect(page.getByRole("button", { name: "Undo restore" })).toBeVisible();
  await page.getByRole("button", { name: "Reset all data" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByRole("button", { name: "Set up my plan" })).toBeVisible();
  const kept = await page.evaluate(async () => {
    const dbs = (await indexedDB.databases?.()) ?? [];
    const name = dbs.find((d) => d.name?.endsWith("-safety"))?.name;
    if (!name) return 0;
    return new Promise<number>((resolve) => {
      const req = indexedDB.open(name);
      req.onsuccess = () => {
        const tx = req.result.transaction("copy", "readonly").objectStore("copy").count();
        tx.onsuccess = () => resolve(tx.result);
        tx.onerror = () => resolve(-1);
      };
      req.onerror = () => resolve(-1);
    });
  });
  expect(kept).toBe(0);
});
