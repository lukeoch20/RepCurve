import { expect, test, type Page } from "@playwright/test";
import { onboard, allSets } from "./helpers";

const setsDone = (page: Page) => page.getByText(/^\d+ of \d+ sets$/);

/** The count sits with the set being done: look there, then come back to the list. */
async function expectCount(page: Page, text: string) {
  await page.getByRole("button", { name: "Back to current set" }).last().click();
  await expect(setsDone(page)).toHaveText(text);
  await allSets(page);
}

test("a set you're not feeling can be skipped, and taken back", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  const total = Number((await setsDone(page).textContent())!.match(/of (\d+)/)![1]);
  const first = (await page.getByRole("heading", { level: 1 }).textContent())!;

  // The set up next can be skipped: it drops out of the count and up next moves on.
  await page.getByRole("button", { name: "Skip this set (set 1)" }).click();
  await expect(setsDone(page)).toHaveText(`0 of ${total - 1} sets`);
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(first);

  // In the list it shows as skipped. Tapping it explains, and Undo skip makes it the set up next again.
  await allSets(page);
  const block = page.locator("article.block").first();
  await expect(block.getByRole("button", { name: /^Set 1: .*, (up next|benchmark)$/ })).toHaveCount(0);
  await block.getByRole("button", { name: "Set 1: skipped" }).click();
  await expect(block).toContainText("It doesn't count against you");
  await block.getByRole("button", { name: "Undo skip" }).click();
  await expectCount(page, `0 of ${total} sets`);
  // (The very first set of a first workout is a benchmark.)
  await expect(block.getByRole("button", { name: /^Set 1: .*, (up next|benchmark)$/ })).toBeVisible();

  // Skipped from the list, then the workout goes on: the next set is logged as usual.
  await block.getByRole("button", { name: /^Set 1: / }).click();
  await block.getByRole("button", { name: "Skip this set (set 1)" }).click();
  await page.getByRole("button", { name: "Back to current set" }).last().click();
  await page.getByRole("button", { name: /^Log set \d+$/ }).click();
  await expect(setsDone(page)).toHaveText(`1 of ${total - 1} sets`);
});
