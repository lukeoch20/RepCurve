import { expect, test } from "@playwright/test";
import { onboard, allSets, logSet } from "./helpers";

test("logging a set asks for its reps in reserve, and 0 drops the next set a step", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  await expect(page.getByRole("group", { name: "Reps in reserve" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Add a set of/ }).click();
  await page.getByRole("button", { name: "Log set 1" }).click();

  // Logged, with the timer running, before anything is answered; and nothing is picked for you.
  const ask = page.getByRole("dialog", { name: "Reps in reserve" });
  const reserve = ask.getByRole("group", { name: "Reps in reserve" });
  await expect(page.getByText(/^1 of \d+ sets$/)).toBeVisible();
  await expect(page.locator(".timer")).toBeVisible();
  await expect(reserve.getByRole("button")).toHaveText(["0", "1", "2", "3+"]);
  for (const b of await reserve.getByRole("button").all()) await expect(b).toHaveAttribute("aria-pressed", "false");
  await reserve.getByRole("button", { name: "0" }).click();
  await expect(ask).toHaveCount(0);

  await allSets(page);
  const block = page.locator("article.block").first();
  await expect(block.getByRole("status").filter({ hasText: "Nothing left in reserve" })).toContainText("Drop to");
  await expect(block.getByRole("button", { name: /^Set 1: .* 0 left, done$/ })).toBeVisible();
});

test("the answer reaches the next set when it's of the same exercise", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: /^Add a set of/ }).click();
  const weight = page.getByRole("group", { name: "Weight" }).locator("b");
  const before = Number(await weight.textContent());
  // With its partner skipped, the first exercise's second set comes straight after its first.
  await allSets(page);
  await page.locator("article.block").nth(1).getByRole("button", { name: "Skip exercise" }).click();
  await page.getByRole("button", { name: "Back to current set" }).last().click();
  await logSet(page, "0");
  await expect(page.getByRole("button", { name: "Log set 2" })).toBeVisible();
  expect(Number(await weight.textContent())).toBeLessThan(before);
});

test("the question can be left blank, and answered or changed later", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  await logSet(page);
  await allSets(page);
  const block = page.locator("article.block").first();
  const row = block.getByRole("button", { name: /^Set 1: / });
  await expect(row).not.toHaveAccessibleName(/left/);
  await row.click();
  await block.getByRole("group", { name: "Reps in reserve" }).getByRole("button", { name: "2" }).click();
  await block.getByRole("button", { name: "Save changes" }).click();
  await expect(row).toHaveAccessibleName(/2 left, done$/);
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
