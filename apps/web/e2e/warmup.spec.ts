import { expect, test, type Page } from "@playwright/test";
import { onboard, openSettings } from "./helpers";

/** Records what the Vibration API is asked for. */
async function recordBuzzes(page: Page): Promise<() => Promise<unknown[]>> {
  await page.addInitScript(() => {
    const w = window as unknown as { buzzes: unknown[] };
    w.buzzes = [];
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: (p: unknown) => (w.buzzes.push(p), true) });
  });
  return () => page.evaluate(() => (window as unknown as { buzzes: unknown[] }).buzzes);
}

const steps = (page: Page) => page.locator(".set.warm .set-row");

test("warm-up steps draw their check with a light tap, and the last gets a double tap", async ({ page }) => {
  const buzzes = await recordBuzzes(page);
  await onboard(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  await expect(steps(page)).toHaveCount(3);
  const check = steps(page).first().locator(".tick path");
  await expect(check).toHaveCSS("stroke-dashoffset", /^1(px)?$/);

  await steps(page).nth(2).click();
  await steps(page).first().click();
  await expect(steps(page).first()).toHaveAttribute("aria-pressed", "true");
  await expect(check).toHaveCSS("stroke-dashoffset", /^0(px)?$/);
  expect(await buzzes()).toEqual([15, 15]);

  // Unticking is silent and doesn't count towards the last one.
  await steps(page).first().click();
  await expect(check).toHaveCSS("stroke-dashoffset", /^1(px)?$/);
  await steps(page).nth(1).click();
  await steps(page).first().click();
  await expect(page.getByText("3 of 3 done")).toBeVisible();
  expect(await buzzes()).toEqual([15, 15, 15, [45, 80, 45]]);
});

test("warm-up checks don't buzz with vibration off, or move with reduced motion", async ({ page }) => {
  const buzzes = await recordBuzzes(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await onboard(page);
  await openSettings(page, "Workout");
  await page.getByRole("switch", { name: /^Vibrate when/ }).uncheck();
  await page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Today" }).click();
  await page.getByRole("button", { name: "Start workout" }).click();
  for (const s of await steps(page).all()) await s.click();
  await expect(page.getByText("3 of 3 done")).toBeVisible();
  await expect(steps(page).first().locator(".tick path")).toHaveCSS("transition-duration", "0s");
  expect(await buzzes()).toEqual([]);
});
