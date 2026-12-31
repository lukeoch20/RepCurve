import { expect, test, type Page } from "@playwright/test";
import { allSets, logSet, onboard, restSheet } from "./helpers";

const progress = (page: Page) => page.getByText(/^\d+ of \d+ sets$/);
const logSetNow = (page: Page) => page.getByRole("button", { name: /^Log set \d+$/ }).first();

/** The middle of the bar along the bottom, where "Log set", "Continue to next set" and stray taps land. */
async function middleOf(page: Page, name: string | RegExp) {
  const box = (await page.getByRole("button", { name }).first().boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-14T08:00:00") });
  await onboard(page, "/", undefined, "A little");
  await page.getByRole("button", { name: "Start workout" }).click();
});

test("between sets a pop-up counts down over the workout and shows what to get ready", async ({ page }) => {
  await page.getByRole("button", { name: "Log set 1" }).click();
  // The question comes first.
  await expect(restSheet(page)).toHaveCount(0);
  await page.getByRole("dialog", { name: "Reps in reserve" }).getByRole("button", { name: "2", exact: true }).click();

  const rest = restSheet(page);
  await expect(rest).toHaveAccessibleName("Switch exercises");
  await expect(rest.getByRole("timer")).toContainText(/0:(20|1\d)/);
  const next = rest.getByRole("region", { name: "Up next" });
  await expect(next).toContainText(/Set 1 of \d/);
  await expect(next).toContainText(/\d+ reps/);
  const name = (await next.getByRole("heading").textContent())!;
  // The workout behind can't be tapped, and tapping outside doesn't close it.
  await page.mouse.click(195, 20);
  await expect(rest).toBeVisible();

  await rest.getByRole("button", { name: "Continue to next set" }).click();
  await expect(rest).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(progress(page)).toHaveText(/^1 of/);
});

test("double taps on an answer or on Continue never log the next set", async ({ page }) => {
  await page.getByRole("button", { name: "Log set 1" }).click();
  await page.getByRole("dialog", { name: "Reps in reserve" }).getByRole("button", { name: "2", exact: true }).dblclick();
  await expect(restSheet(page)).toBeVisible();
  await expect(restSheet(page).getByRole("timer")).toContainText(/0:(20|1[5-9])/);

  await page.waitForTimeout(700);
  const [x, y] = await middleOf(page, "Continue to next set");
  await page.mouse.dblclick(x, y);
  await expect(restSheet(page)).toHaveCount(0);
  await expect(progress(page)).toHaveText(/^1 of/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // And a moment later the button works again.
  await logSet(page);
  await expect(progress(page)).toHaveText(/^2 of/);
});

test("it closes by itself when the time is up, and a tap just then logs nothing", async ({ page }) => {
  await logSet(page, "2", undefined, "keep");
  await page.waitForTimeout(700);
  const [x, y] = await middleOf(page, "Continue to next set");
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  // Step to the moment it closes, then tap where Continue was.
  await page.clock.runFor(10_000);
  for (let i = 0; i < 120 && (await restSheet(page).isVisible()); i++) await page.clock.runFor(100);
  await expect(restSheet(page)).toHaveCount(0);
  await page.mouse.click(x, y);
  await expect(progress(page)).toHaveText(/^1 of/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveText(/^Switch now\. Next: A2 /);
  await expect(page.getByRole("timer")).toContainText("Switch now");

  // More time brings the pop-up back.
  await page.clock.runFor(1500);
  await page.getByRole("timer").getByRole("button", { name: "+15 s" }).click();
  await expect(restSheet(page)).toBeVisible();
});

test("hidden, the countdown carries on in a card, and the next set's pop-up still comes", async ({ page }) => {
  await logSet(page, "2", undefined, "keep");
  await page.keyboard.press("Escape");
  await expect(restSheet(page)).toHaveCount(0);
  await expect(page.getByRole("timer")).toContainText("Switch exercises");
  await allSets(page);
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByRole("button", { name: "Back to current set" }).last().click();

  await logSetNow(page).click();
  await page.getByRole("dialog", { name: "Reps in reserve" }).getByRole("button", { name: "Close" }).click();
  await expect(restSheet(page)).toHaveAccessibleName("Rest");
});

test("the time can be changed in the pop-up, and it's there again after a reload", async ({ page }) => {
  await logSet(page, "2");
  await logSet(page, "2", undefined, "keep");
  const rest = restSheet(page);
  await rest.getByRole("button", { name: "+15 s" }).click();
  await expect(rest.getByRole("timer")).toContainText(/1:(1\d|[2-9]\d)/);
  await rest.getByRole("button", { name: /Rest timer\. Tap to change/ }).click();
  await page.getByRole("dialog", { name: "Rest length" }).getByRole("button", { name: "2:00" }).click();
  await expect(rest.getByRole("timer")).toContainText(/(2:00|1:5\d)/);
  // Changes are saved a moment after they're made.
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(rest.getByRole("timer")).toContainText(/(2:00|1:[45]\d)/);
  await expect(progress(page)).toHaveText(/^2 of/);
});

test("a late tap after it closes by itself logs nothing either, and picking a rest length outlives it", async ({ page }) => {
  await logSet(page, "2");
  await logSet(page, "2", undefined, "keep");
  await page.waitForTimeout(700);
  const [x, y] = await middleOf(page, "Continue to next set");
  await restSheet(page).getByRole("button", { name: /Rest timer\. Tap to change/ }).click();
  const lengths = page.getByRole("dialog", { name: "Rest length" });
  await page.clock.fastForward(62_000);
  await expect(restSheet(page)).toHaveCount(0);
  await expect(lengths).toBeVisible();
  // Longer than has passed: the rest picks up again.
  await lengths.getByRole("button", { name: "2:00" }).click();
  await expect(restSheet(page).getByRole("timer")).toContainText(/0:[45]\d/);

  await page.waitForTimeout(700);
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  await page.clock.runFor(45_000);
  for (let i = 0; i < 150 && (await restSheet(page).isVisible()); i++) await page.clock.runFor(100);
  await page.clock.runFor(700);
  await page.mouse.click(x, y);
  await expect(progress(page)).toHaveText(/^2 of/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a double tap on a rest length doesn't end the rest or log a set", async ({ page }) => {
  await logSet(page, "2");
  await logSet(page, "2", undefined, "keep");
  const open = () => page.getByRole("button", { name: /Rest timer\. Tap to change/ }).click();
  await open();
  await page.getByRole("dialog", { name: "Rest length" }).getByRole("button", { name: "3:00" }).dblclick();
  await expect(restSheet(page).getByRole("timer")).toContainText(/2:[45]\d|3:00/);
  await restSheet(page).getByRole("button", { name: "Hide timer" }).click();
  await open();
  await page.getByRole("dialog", { name: "Rest length" }).getByRole("button", { name: "1:30" }).dblclick();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(progress(page)).toHaveText(/^2 of/);
});

test("it stays hidden when the set is deleted, and Continue leaves All sets", async ({ page }) => {
  await logSet(page, "2", undefined, "keep");
  // Enter on opening does nothing: no button starts focused.
  await page.keyboard.press("Enter");
  await expect(restSheet(page)).toBeVisible();
  await restSheet(page).getByRole("button", { name: "Hide timer" }).click();
  await allSets(page);
  const block = page.locator("article.block").first();
  await block.getByRole("button", { name: /^Set 1: / }).click();
  await block.getByRole("button", { name: "Delete" }).click();
  await expect(block.getByRole("button", { name: /^Set 1: .*(up next|to do)$/ })).toBeVisible();
  await expect(restSheet(page)).toHaveCount(0);

  await block.getByRole("button", { name: /^Set 1: / }).click();
  await logSet(page, "2", block.getByRole("button", { name: "Log set 1" }), "keep");
  await restSheet(page).getByRole("button", { name: "Continue to next set" }).click();
  await expect(logSetNow(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "All sets" })).toHaveCount(0);
});

test("the preview shows the next set as it was already changed", async ({ page }) => {
  await logSet(page, "2", undefined, "keep");
  await restSheet(page).getByRole("button", { name: "Continue to next set" }).click();
  const reps = page.getByRole("group", { name: "Reps" });
  await page.getByRole("button", { name: "More reps" }).click();
  const now = (await reps.locator("b").textContent())!;
  await allSets(page);
  const block = page.locator("article.block").first();
  await block.getByRole("button", { name: /^Set 2: / }).click();
  await logSet(page, "2", block.getByRole("button", { name: "Log set 2" }), "keep");
  await expect(restSheet(page).getByRole("region", { name: "Up next" })).toContainText(`${now} reps`);
});
