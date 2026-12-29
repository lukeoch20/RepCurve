import { expect, test } from "@playwright/test";
import { onboard, openSettings, allSets } from "./helpers";

test("how a set felt decides the next one: nothing is picked for you, and lost form drops a step", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  await allSets(page);
  const block = page.locator("article.block").first();
  await block.getByRole("button", { name: /^Add a set of/ }).click();
  await block.getByRole("button", { name: /^Set 1: / }).click();
  const felt = block.getByRole("group", { name: "How it felt" });
  for (const b of await felt.getByRole("button").all()) await expect(b).toHaveAttribute("aria-pressed", "false");
  await expect(felt.getByRole("button")).toHaveText(["Easy", "Right", "Too hard", "Form broke"]);
  await felt.getByRole("button", { name: "Form broke" }).click();
  await block.getByRole("button", { name: "Log set 1" }).click();
  await expect(block.getByRole("status").filter({ hasText: "Your form went" })).toContainText("Drop to");
  await expect(block.getByRole("button", { name: /^Set 1: .* Form, done$/ })).toBeVisible();
});

test("someone who counts reps left can log those instead", async ({ page }) => {
  await onboard(page);
  await openSettings(page, "Workout preferences");
  await page.getByRole("switch", { name: "Count reps left" }).check();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page.getByRole("button", { name: "Start workout" }).click();
  await allSets(page);
  const block = page.locator("article.block").first();
  await block.getByRole("button", { name: /^Set 1: / }).click();
  await block.getByRole("group", { name: "Effort" }).getByRole("button", { name: "3 left" }).click();
  await block.getByRole("button", { name: "Log set 1" }).click();
  await expect(block.getByRole("button", { name: /^Set 1: .* 3 left, done$/ })).toBeVisible();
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
