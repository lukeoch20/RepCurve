import { expect, test, type Page } from "@playwright/test";
import { onboard, openLooks, logSet } from "./helpers";

const styleGroup = (page: Page) => page.getByRole("group", { name: "Style" });
const look = (page: Page, name: string) => styleGroup(page).getByRole("button", { name: new RegExp(`^${name}`) });

/** The next session, start to finish screen: one set of a lifting day, or a cardio day ended early. */
async function quickSession(page: Page) {
  await page.getByRole("button", { name: "Start workout" }).click();
  const set = page.getByRole("button", { name: "Log set 1" }).first();
  const cardio = page.getByRole("region", { name: "Segment timer" });
  await expect(set.or(cardio).first()).toBeVisible();
  if (await cardio.isVisible()) {
    await page.getByRole("button", { name: "Finish early" }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    return;
  }
  await logSet(page);
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
}

test("in RepCurve a new user's earned looks are locked, show their routes, and can't be put on", async ({ page }) => {
  await onboard(page);
  await openLooks(page);
  await expect(styleGroup(page).getByRole("button")).toHaveCount(6);

  // Free: Fieldhouse and Clubhouse.
  for (const name of ["Fieldhouse", "Clubhouse"]) await expect(look(page, name)).not.toHaveAttribute("aria-disabled", "true");

  // Earned: dimmed with a lock and their routes, with how far there is to go.
  for (const name of ["Foundry", "Arcade", "Gold Cup", "Diamond"]) await expect(look(page, name)).toHaveAttribute("aria-disabled", "true");
  const forge = look(page, "Foundry");
  await expect(forge).toContainText("Locked. Unlocks with: 10 workouts (10 to go)");
  await expect(forge).toContainText("a 4-week streak (4 weeks to go)");
  await expect(forge.locator(".look-lock")).toBeVisible();

  // Tapping a locked look does nothing.
  await forge.click({ force: true });
  await expect(page.locator("html")).toHaveAttribute("data-style", "bluebird");

  // Its colours still show, so there's something to look forward to.
  await expect(forge.locator(".swatches i")).toHaveCount(3);

  // Progress names the next look to earn.
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.getByRole("region", { name: "Next look" })).toContainText("Next look: Foundry");
});

test("each look shows its own colours whatever look is on", async ({ page }) => {
  await onboard(page, "/test/");
  await openLooks(page);
  const colours = (name: string) => look(page, name).locator(".swatches i").evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  const before = await colours("Fieldhouse");
  await look(page, "Arcade").click();
  await expect(page.locator("html")).toHaveAttribute("data-style", "pixel");
  expect(await colours("Fieldhouse")).toEqual(before);
  expect(before[0]).toBe("rgb(255, 189, 33)");
  expect(await colours("Clubhouse")).not.toEqual(before);
});

test("in RepCurve Test every look is open, and says how it's earned in RepCurve", async ({ page }) => {
  await onboard(page, "/test/");
  await openLooks(page);
  for (const name of ["Foundry", "Arcade", "Gold Cup", "Diamond"]) await expect(look(page, name)).not.toHaveAttribute("aria-disabled", "true");
  await expect(look(page, "Foundry")).toContainText("Open in the test app. In RepCurve it unlocks with: 10 workouts");
});

test("the tenth workout unlocks Foundry, and Try it puts it on", async ({ page }) => {
  test.setTimeout(120_000);
  await onboard(page);
  for (let i = 1; i < 10; i++) {
    await quickSession(page);
    await expect(page.getByRole("region", { name: "New look" })).toHaveCount(0);
    await page.getByRole("button", { name: "Back to Today" }).click();
  }
  await quickSession(page);
  const banner = page.getByRole("region", { name: "New look" });
  await expect(banner).toContainText("New look unlocked: Foundry");
  await banner.getByRole("button", { name: "Try it" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-style", "forge");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(banner).toContainText("Foundry is on.");
  await page.getByRole("button", { name: "Back to Today" }).click();

  // Open in Settings now, and still the next one to earn on Progress is Arcade.
  await openLooks(page);
  await expect(look(page, "Foundry")).toHaveAttribute("aria-pressed", "true");
  await expect(look(page, "Foundry")).not.toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.getByRole("region", { name: "Next look" })).toContainText("Next look: Arcade");
});
