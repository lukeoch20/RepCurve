import { expect, test, type Page } from "@playwright/test";
import { onboard, allSets } from "./helpers";

const setsDone = (page: Page) => page.getByText(/^\d+ of \d+ sets$/);
const total = async (page: Page) => Number((await setsDone(page).textContent())!.match(/of (\d+)/)![1]);

/** The count sits with the set being done: look there, then come back to the list. */
async function expectCount(page: Page, text: string) {
  await page.getByRole("button", { name: "Back to current set" }).last().click();
  await expect(setsDone(page)).toHaveText(text);
  await allSets(page);
}

test("a set can be added to an exercise, logged like the others, and taken back until it is", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  const before = await total(page);
  await allSets(page);
  const block = page.locator("article.block").first();
  const name = (await block.locator(".exercise-link").textContent())!;
  const planned = await block.locator(".set").count();

  await block.getByRole("button", { name: `Add a set of ${name}` }).click();
  await expectCount(page, `0 of ${before + 1} sets`);
  await expect(block.locator(".set")).toHaveCount(planned + 1);
  await expect(block.locator(".block-target").first()).toContainText(`${planned} set${planned === 1 ? "" : "s"} + 1 added`);

  // Not logged yet: it can go again.
  await block.getByRole("button", { name: `Remove set ${planned + 1}` }).click();
  await expectCount(page, `0 of ${before} sets`);
  await expect(block.locator(".set")).toHaveCount(planned);

  // Added and logged: it counts and stays.
  await block.getByRole("button", { name: `Add a set of ${name}` }).click();
  await block.getByRole("button", { name: new RegExp(`^Set ${planned + 1}: .*, to do$`) }).click();
  await block.getByRole("button", { name: `Log set ${planned + 1}` }).click();
  await expectCount(page, `1 of ${before + 1} sets`);
  await expect(block.getByRole("button", { name: `Remove set ${planned + 1}` })).toHaveCount(0);
});

test("each exercise says why it has this weight", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  const why = page.getByRole("button", { name: /^Why this (weight|target)\?$/ });
  await expect(why).toHaveAttribute("aria-expanded", "false");
  await why.click();
  await expect(why).toHaveAttribute("aria-expanded", "true");
  // Nothing is known yet: week one starts from a cautious guess.
  await expect(page.locator(".why-panel")).toContainText("First time");
  await why.click();
  await expect(page.locator(".why-panel")).toHaveCount(0);
});

test("the end of a switch is announced, not just beeped", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: "Log set 1" }).first().click();
  const dock = page.getByRole("timer");
  await expect(dock).toContainText("Switch");
  // Shorten the 20-second switch so it runs out.
  await dock.getByRole("button", { name: "−15 s" }).click();
  await expect(page.getByRole("alert")).toHaveText(/^Switch now\. Next: A2 .+, set 1 of \d+$/, { timeout: 10_000 });
});
