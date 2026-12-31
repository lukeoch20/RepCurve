import { expect, test, type Page } from "@playwright/test";
import { allSets, hideRest, logSet, onboard, openSettings, restSheet } from "./helpers";

// A brand-new user: hints on (the other specs turn them off). The pat on the back stays off here.
test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("repcurve.pats", "off"));
});

const guideHint = (page: Page) => page.getByText("Tap an exercise for setup and form tips.");
const setHint = (page: Page) => page.getByText("Adjust the numbers to match what you did.");
const seen = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem("repcurve.tips") ?? "{}") as { seen?: string[] }).seen ?? []);
const today = (page: Page) => page.getByRole("button", { name: "Today", exact: true }).click();

for (const split of ["Push / Pull", undefined] as const) {
  test(`a first workout reaches Log set with nothing to dismiss (${split ?? "Full body"})`, async ({ page }) => {
    await onboard(page, "/", split);
    await expect(guideHint(page)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Start workout" }).click();

    await expect(setHint(page)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Stop if you feel sharp pain or joint pain.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Log set 1" })).toBeInViewport();
    // All sets and back is the same visit.
    await allSets(page);
    await page.getByRole("button", { name: "Back to current set" }).last().click();
    await expect(setHint(page)).toBeVisible();

    await logSet(page);
    await expect(setHint(page)).toHaveCount(0);
  });
}

test("each hint shows on one visit, and opening a guide ends the first", async ({ page }) => {
  await onboard(page, "/", "Push / Pull");
  // Below the fold it hasn't been seen, so leaving doesn't use it up.
  await page.evaluate(() => window.scrollTo(0, 0));
  await guideHint(page).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 120));
  await expect.poll(() => seen(page)).toEqual(["today.howto"]);
  await expect(guideHint(page)).toBeVisible();

  await page.locator(".lineup .exercise-link").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(guideHint(page)).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("button", { name: "Start workout" })).toBeVisible();
  await expect(guideHint(page)).toHaveCount(0);
});

test("hints turned off or skipped before stay off, and Show hints again brings both back", async ({ page }) => {
  await onboard(page, "/", "Push / Pull");
  await page.evaluate(() => localStorage.setItem("repcurve.tips", JSON.stringify({ off: true, seen: ["today.howto"] })));
  await page.reload();
  await expect(page.getByRole("button", { name: "Start workout" })).toBeVisible();
  await expect(guideHint(page)).toHaveCount(0);

  // Turning them back on keeps what was already seen.
  await openSettings(page, "Workout preferences");
  const show = page.getByRole("switch", { name: /Show workout hints/ });
  await expect(show).not.toBeChecked();
  await show.check();
  await today(page);
  await expect(guideHint(page)).toHaveCount(0);

  await openSettings(page, "Workout preferences");
  await page.getByRole("button", { name: "Show hints again" }).click();
  await expect(page.getByText("You'll see both hints again as you work out.")).toBeVisible();
  await today(page);
  await expect(guideHint(page)).toBeVisible();
});

test("the sets and reps guide opens in place, with this workout's examples", async ({ page }) => {
  await onboard(page, "/", "Push / Pull");
  const guide = page.getByRole("button", { name: "Sets, reps & pairs" });
  await expect(guide).toHaveAttribute("aria-expanded", "false");
  await guide.click();
  await expect(page.getByText(/^\d+ × \d+ means \w+ sets? of \d+ reps\.$/)).toBeVisible();
  await expect(page.getByText("A1 and A2 are a pair. Do one set of each in the order shown.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a painful set opens the stop flow, with no question about reps in reserve", async ({ page }) => {
  await onboard(page, "/", "Push / Pull");
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: "It hurt" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toHaveCount(1);
  await expect(sheet.getByRole("heading", { name: "Exercise stopped" })).toBeVisible();
  await expect(sheet).toContainText("We'll check how it feels before you try it again.");
  await expect(sheet).not.toContainText("lighter");
  await sheet.getByRole("button", { name: "Continue without this exercise" }).click();
  // Then the rest, and the next exercise.
  await expect(restSheet(page)).toBeVisible();
  await hideRest(page);
  await expect(sheet).toHaveCount(0);
});

test("ending early says what is saved, for one set and for several", async ({ page }) => {
  await onboard(page, "/", "Push / Pull", "A little");
  await page.getByRole("button", { name: "Start workout" }).click();
  const end = async () => {
    await page.locator(".runner-head").getByRole("button", { name: "End" }).click();
    return page.getByRole("dialog", { name: "End this session?" });
  };
  let sheet = await end();
  await expect(sheet).toContainText("Nothing is logged yet.");
  await sheet.getByRole("button", { name: "Keep going" }).click();
  await logSet(page);
  sheet = await end();
  await expect(sheet).toContainText("1 set logged. Tap 'Finish and save' to keep it. Remaining sets will count as skipped.");
  await sheet.getByRole("button", { name: "Keep going" }).click();
  await logSet(page);
  sheet = await end();
  await expect(sheet).toContainText("2 sets logged. Tap 'Finish and save' to keep them.");
});

test("the plan counts a skipped session as skipped, not done", async ({ page }) => {
  await onboard(page, "/", "Push / Pull");
  await page.getByRole("button", { name: "Skip this one" }).click();
  await page.getByRole("button", { name: "Skip it", exact: true }).click();
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(page.getByRole("heading", { name: /^0 of \d done · 1 skipped$/ })).toBeVisible();
});
