import { expect, test, type Page } from "@playwright/test";
import { openSettings } from "./helpers";

async function setUp(page: Page, split?: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Set up my plan" }).click();
  await page.getByRole("group", { name: "Sex" }).getByRole("button", { name: "Female", exact: true }).click();
  await page.getByLabel("Age").fill("29");
  await page.getByLabel("Weight (lb)").fill("140");
  await page.getByLabel("Height (ft)").fill("5");
  await page.getByLabel("(in)").fill("6");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /New to it/ }).click();
  await page.getByRole("button", { name: "Next" }).click();
  // Schedule: a new lifter is recommended full body, with a reason; the others open under Change.
  await expect(page.getByText("Recommended: Full body")).toBeVisible();
  await expect(page.getByRole("group", { name: "Split" })).toHaveCount(0);
  if (split) {
    await page.getByRole("button", { name: "Change" }).click();
    const choice = page.getByRole("group", { name: "Split" });
    await expect(choice.getByRole("button", { name: /^Full body \(recommended\)/ })).toHaveAttribute("aria-pressed", "true");
    await expect(choice).toContainText("Upper day: chest, back, shoulders and arms");
    await choice.getByRole("button", { name: new RegExp(`^${split} (Push|Upper) day`) }).click();
    await expect(page.getByText(`Your choice: ${split}`)).toBeVisible();
  }
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  const weights = page.getByRole("group", { name: "Dumbbell weights" });
  for (const w of ["10", "15", "20"]) await weights.getByRole("button", { name: w, exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Start training" }).click();
}

test("full body is the default split for a new lifter", async ({ page }) => {
  await setUp(page);
  await expect(page.getByRole("heading", { name: "Full body A" })).toBeVisible();
});

test("push/pull and upper/lower can be chosen instead, and changed later", async ({ page }) => {
  await setUp(page, "Push / Pull");
  await expect(page.getByRole("heading", { name: "Push day" })).toBeVisible();
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(page.getByText("Pull day").first()).toBeVisible();

  await openSettings(page, "Profile & equipment");
  await page.getByRole("button", { name: "Edit profile, schedule and equipment" }).click();
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Next" }).click();
  // An explicit choice is kept when editing.
  await expect(page.getByText("Your choice: Push / Pull")).toBeVisible();
  await page.getByRole("button", { name: "Change" }).click();
  await page.getByRole("group", { name: "Split" }).getByRole("button", { name: /^Upper \/ Lower/ }).click();
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Upper body" })).toBeVisible();
});

test("push/pull/legs needs three lifting days, and says so", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Set up my plan" }).click();
  await page.getByRole("group", { name: "Sex" }).getByRole("button", { name: "Female", exact: true }).click();
  await page.getByLabel("Age").fill("29");
  await page.getByLabel("Weight (lb)").fill("140");
  await page.getByLabel("Height (ft)").fill("5");
  await page.getByLabel("(in)").fill("6");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /New to it/ }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Change" }).click();
  const choice = page.getByRole("group", { name: "Split" });
  const ppl = choice.getByRole("button", { name: /^Push \/ Pull \/ Legs/ });
  // Four days with the default goal is three lifting days: push/pull/legs can be chosen.
  await ppl.click();
  await expect(ppl).toHaveAttribute("aria-pressed", "true");
  // Three days is two lifting days and a cardio day: it can't, the plan falls back to full body, and the reason shows.
  const days = page.getByRole("group", { name: "Days a week" });
  await days.getByRole("button", { name: "3", exact: true }).click();
  await expect(ppl).toHaveAttribute("aria-disabled", "true");
  await expect(ppl).toContainText("your schedule has 2 (the rest are cardio)");
  await expect(choice.getByRole("button", { name: /^Full body/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status").filter({ hasText: "runs full body for now" })).toBeVisible();
  // Tapping it does nothing; going back to four days brings the choice back.
  await ppl.click({ force: true });
  await expect(ppl).toHaveAttribute("aria-pressed", "false");
  await days.getByRole("button", { name: "4", exact: true }).click();
  await expect(ppl).toHaveAttribute("aria-pressed", "true");
});
