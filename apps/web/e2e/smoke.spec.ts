import { expect, test } from "@playwright/test";
import { onboard, openSettings, logSet } from "./helpers";


test("a new user sets up, logs sets with the rest timer, finishes, and keeps progress after reload", async ({ page }) => {
  await onboard(page);

  await expect(page.getByRole("heading", { name: "Full body A" })).toBeVisible();
  await page.getByRole("button", { name: "Start workout" }).click();

  // Log the first set, say what it had left, and get coaching plus a switch timer.
  await logSet(page, "2");
  await expect(page.getByRole("status").filter({ hasText: /Same (weight|again) next round/ }).first()).toBeVisible();
  const dock = page.getByRole("timer");
  await expect(dock).toContainText("Switch");
  await dock.getByRole("button", { name: "+15 s" }).click();

  // Second exercise of the pair, then a full rest.
  await logSet(page);
  await expect(dock).toContainText("Rest");
  await dock.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByText(/^2 of \d+ sets$/)).toBeVisible();

  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await expect(page.getByRole("heading", { name: "Next time" })).toBeVisible();
  await page.getByRole("button", { name: "Back to Today" }).click();

  await expect(page.getByText(/^Session 2\b/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^Session 2\b/)).toBeVisible();

  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Progress", level: 1 })).toBeVisible();
  await expect(page.locator(".stat").first()).toContainText("1");
});

test("rest length can be set from settings and the plan adapts", async ({ page }) => {
  await onboard(page);
  // The top card summarises the session: estimated minutes and exercises.
  const summary = page.getByText(/min · \d+ exercises/).first();
  const before = (await summary.innerText()) + (await page.locator(".dose").allInnerTexts()).join("|");
  await openSettings(page, "Workout preferences");
  await page.getByRole("group", { name: "Rest after each round" }).getByRole("button", { name: "2:00" }).click();
  await expect(page.getByRole("group", { name: "Rest after each round" }).getByRole("button", { name: "2:00" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start workout" })).toBeVisible();
  // Two-minute rests take more of the time budget, so the session is re-planned.
  const after = (await summary.innerText()) + (await page.locator(".dose").allInnerTexts()).join("|");
  expect(after).not.toEqual(before);
});
