import { expect, test } from "@playwright/test";
import { onboard, allSets } from "./helpers";

test("reps in reserve decide the next set: nothing is picked for you, and 0 drops a step", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  await allSets(page);
  const block = page.locator("article.block").first();
  await block.getByRole("button", { name: /^Add a set of/ }).click();
  await block.getByRole("button", { name: /^Set 1: / }).click();
  const reserve = block.getByRole("group", { name: "Reps in reserve" });
  await expect(reserve.getByRole("button")).toHaveText(["0", "1", "2", "3+"]);
  for (const b of await reserve.getByRole("button").all()) await expect(b).toHaveAttribute("aria-pressed", "false");
  await reserve.getByRole("button", { name: "0" }).click();
  await block.getByRole("button", { name: "Log set 1" }).click();
  await expect(block.getByRole("status").filter({ hasText: "Nothing left in reserve" })).toContainText("Drop to");
  await expect(block.getByRole("button", { name: /^Set 1: .* 0 left, done$/ })).toBeVisible();
});

test("a regular lifter can enter a recent weight, and it starts that exercise", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Set up my plan" }).click();
  await page.getByRole("group", { name: "Sex" }).getByRole("button", { name: "Male", exact: true }).click();
  await page.getByLabel("Age").fill("33");
  await page.getByLabel("Weight (lb)").fill("185");
  await page.getByLabel("Height (ft)").fill("5");
  await page.getByLabel("(in)").fill("10");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /I train regularly/ }).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next" }).click();
  const weights = page.getByRole("group", { name: "Dumbbell weights" });
  for (const w of ["20", "30", "40", "50"]) await weights.getByRole("button", { name: w, exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();

  await expect(page.getByRole("heading", { name: "What have you lifted lately?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip" })).toBeEnabled();
  await page.getByLabel("Exercise").selectOption({ label: "Goblet squat" });
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  await page.getByLabel("Weight lifted (lb)").fill("50");
  await page.getByLabel("Reps").fill("10");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator(".lineup-item").filter({ hasText: "Goblet squat" })).toContainText("50 lb");
  await page.getByRole("button", { name: "Start training" }).click();
  await expect(page.locator("main")).toContainText("50 lb");
});
