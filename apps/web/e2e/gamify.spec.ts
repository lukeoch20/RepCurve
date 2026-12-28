import { expect, test } from "@playwright/test";
import { onboard } from "./helpers";

test("a first workout earns a badge, starts the monthly challenge, and fills Progress", async ({ page }) => {
  await onboard(page);
  // Nothing to count yet, so no challenge on Today.
  await expect(page.getByRole("region", { name: /challenge$/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Start session" }).click();
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await expect(page.getByRole("heading", { name: "New badge!" })).toBeVisible();
  await expect(page.getByText("First workout", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();

  // Today: this month's challenge, one workout in.
  const challenge = page.getByRole("region", { name: /challenge$/ });
  await expect(challenge).toBeVisible();
  await expect(challenge.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");

  await page.getByRole("button", { name: "Progress" }).click();
  await expect(page.getByRole("heading", { name: "Trophies" })).toBeVisible();
  await expect(page.getByText(/^1 of \d+ earned$/)).toBeVisible();
  await page.getByRole("button", { name: /^First workout: earned/ }).click();
  await expect(page.getByRole("dialog", { name: "First workout" })).toContainText("Finish your first workout");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("heading", { name: "Personal records" })).toBeVisible();
  await expect(page.getByText(/^Lv \d+$/).first()).toBeVisible();
  await expect(page.getByRole("img", { name: /: 1 days? with a workout$/ })).toBeVisible();
});

test("the calendar shows a whole year, and a month in it opens", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 18, 9));
  await onboard(page);
  await page.getByRole("button", { name: "Start session" }).click();
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.clock.setFixedTime(new Date(2027, 0, 5, 9));
  await page.reload();
  await page.getByRole("button", { name: "Progress" }).click();

  await page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name: "Year" }).click();
  const year = page.getByRole("group", { name: /^Workouts in / });
  await expect(year).toHaveAccessibleName("Workouts in 2027");
  await expect(page.getByRole("button", { name: "Next year" })).toBeDisabled();
  await page.getByRole("button", { name: "Previous year" }).click();
  await expect(year).toHaveAccessibleName("Workouts in 2026");
  await expect(year.getByRole("button")).toHaveCount(12);
  await expect(page.getByRole("button", { name: "Previous year" })).toBeDisabled();
  // Before the first workout there's nothing to open.
  await expect(year.getByRole("button", { name: "October 2026: 0 workout days" })).toBeDisabled();
  await year.getByRole("button", { name: "November 2026: 1 workout day" }).click();
  await expect(page.getByRole("img", { name: "November 2026: 1 days with a workout" })).toBeVisible();
});

test("no screen is wider than the phone (nothing scrolls sideways)", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start session" }).click();
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  const width = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await width()).toBe(0);
  await page.getByRole("button", { name: "Done" }).click();
  for (const tab of ["Today", "Plan", "Progress", "Settings"]) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    expect(await width(), tab).toBe(0);
  }
});
