import { expect, test, type Page } from "@playwright/test";
import { allSets, onboard } from "./helpers";

const exercisesInHeader = async (page: Page) =>
  Number((await page.getByText(/min · \d+ exercises/).first().textContent())!.match(/(\d+) exercises/)![1]);
const lengths = async (page: Page) => {
  await page.getByRole("button", { name: /^Today's time:/ }).click();
  return page.getByRole("dialog", { name: "Today's time" });
};

test("today's time goes from 10 minutes up: more time adds work, less takes exercises away", async ({ page }) => {
  await onboard(page);
  const usual = await exercisesInHeader(page);
  const sheet = await lengths(page);
  const chips = sheet.getByRole("group", { name: "Time" }).getByRole("button");
  await expect(chips.filter({ hasText: /^20$/ })).toHaveAttribute("aria-pressed", "true");
  await expect(sheet).toContainText("Your usual length");

  // Only lengths that change the session are offered, from 10 to at most 60 minutes, and each
  // longer one plans at least as much as the one before.
  const offered = (await chips.allInnerTexts()).map(Number);
  expect(offered[0]).toBe(10);
  expect(offered.at(-1)!).toBeLessThanOrEqual(60);
  expect(offered).toEqual([...offered].sort((a, b) => a - b));
  let before = 0;
  for (const m of offered) {
    await chips.filter({ hasText: new RegExp(`^${m}$`) }).click();
    const planned = Number((await sheet.getByRole("status").innerText()).match(/for (\d+) exercises?/)![1]);
    expect(planned, `${m} minutes`).toBeGreaterThanOrEqual(before);
    before = planned;
  }

  // Nothing changes until it's confirmed; then Today follows, and says so on the button.
  await sheet.getByRole("button", { name: "Close" }).click();
  expect(await exercisesInHeader(page)).toBe(usual);
  await lengths(page);
  await chips.filter({ hasText: /^10$/ }).click();
  await expect(sheet).toContainText("A shorter session");
  await sheet.getByRole("button", { name: "Update workout" }).click();
  await expect(page.getByRole("button", { name: "Today's time: 10 min" })).toBeVisible();
  expect(await exercisesInHeader(page)).toBeLessThan(usual);

  // And back to usual.
  await lengths(page);
  await chips.filter({ hasText: /^20$/ }).click();
  await sheet.getByRole("button", { name: "Update workout" }).click();
  expect(await exercisesInHeader(page)).toBe(usual);
});

test("a session started on a long day runs the longer plan", async ({ page }) => {
  await onboard(page);
  const sheet = await lengths(page);
  await sheet.getByRole("group", { name: "Time" }).getByRole("button").last().click();
  await sheet.getByRole("button", { name: "Update workout" }).click();
  const planned = await exercisesInHeader(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  await allSets(page);
  await expect(page.locator("article.block")).toHaveCount(planned);
});
