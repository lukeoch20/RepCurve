import { expect, test, type Page } from "@playwright/test";
import { onboard } from "./helpers";

/** A 70-year-old who has never trained, set up through the first screens. */
async function setUpAt70(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Set up my plan" }).click();
  await page.getByRole("group", { name: "Sex" }).getByRole("button", { name: "Female", exact: true }).click();
  await page.getByLabel("Age").fill("70");
  await page.getByLabel("Weight (lb)").fill("150");
  await page.getByLabel("Height (ft)").fill("5");
  await page.getByLabel("(in)").fill("5");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /New to it/ }).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("group", { name: "Dumbbells" }).getByRole("button", { name: "None" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Start training" }).click();
}

test("health questions at 70: a yes puts training on hold until a doctor has cleared them", async ({ page }) => {
  await setUpAt70(page);
  const q = page.getByRole("region", { name: "Three questions before you start" });
  await expect(q).toBeVisible();
  await expect(page.getByRole("button", { name: "Start session" })).toHaveCount(0);
  await expect(q.getByRole("button", { name: "Save my answers" })).toBeDisabled();
  await q.getByRole("group", { name: "Health condition" }).getByRole("button", { name: "No" }).click();
  await q.getByRole("group", { name: "Symptoms" }).getByRole("button", { name: "Yes" }).click();
  await q.getByRole("group", { name: "Doctor's limits" }).getByRole("button", { name: "No" }).click();
  await q.getByRole("button", { name: "Save my answers" }).click();

  await expect(page.getByRole("heading", { name: "Check with your doctor first" })).toBeVisible();
  await expect(page.locator("main")).toContainText("call your local emergency number");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Check with your doctor first" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start session" })).toHaveCount(0);
  await page.getByRole("button", { name: "I've been cleared" }).click();
  await page.getByRole("button", { name: "Yes, they have" }).click();
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page.getByRole("button", { name: "End" })).toBeVisible();
});

test("health questions can wait, and be answered later from Settings", async ({ page }) => {
  await setUpAt70(page);
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("button", { name: "Start session" })).toBeVisible();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Answer them again" }).click();
  await page.getByRole("button", { name: "Today" }).click();
  await expect(page.getByRole("region", { name: "Three questions before you start" })).toBeVisible();
});

test("back after a month: illness or injury waits for a go-ahead, then starts gentler; counts are on the device", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-05T07:00:00") });
  await onboard(page);
  await page.getByRole("button", { name: "Start session" }).click();
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("heading", { name: "What kept you away?" })).toHaveCount(0);

  await page.clock.setFixedTime(new Date("2026-11-05T07:00:00"));
  await page.reload();
  const ask = page.getByRole("region", { name: "What kept you away?" });
  await ask.getByRole("button", { name: /Illness, injury or surgery/ }).click();
  await ask.getByRole("button", { name: "Shoulders" }).click();
  await ask.getByRole("button", { name: "Not yet" }).click();
  await expect(page.getByRole("heading", { name: "Your plan is waiting for you" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start session" })).toHaveCount(0);
  await page.getByRole("button", { name: "I've been cleared" }).click();
  await page.getByRole("button", { name: "Yes, they have" }).click();
  await expect(page.getByRole("button", { name: "Start session" })).toBeVisible();
  // A month off would be 10% lighter; after an illness it's the next tier.
  await expect(page.locator("main")).toContainText("Weights are about 15% lighter");

  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Show the counts" }).click();
  const counts = page.getByRole("list", { name: "Counts" });
  await expect(counts).toContainText("Strength sessions: 1");
  await expect(counts).toContainText("Sets that hurt: none");
  await counts.scrollIntoViewIfNeeded();
});
