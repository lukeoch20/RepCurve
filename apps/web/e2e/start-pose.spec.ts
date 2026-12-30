import { expect, test, type Locator, type Page } from "@playwright/test";
import { onboard } from "./helpers";

/** The drawing is there and its file really loaded. */
async function drawn(img: Locator) {
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
}
const badge = (page: Page) => page.locator("main .now-art img");

test("a workout shows how each exercise starts, small beside its name and large in the how-to", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  const seen = new Set<string>();
  for (let i = 0; i < 3; i++) {
    await drawn(badge(page));
    seen.add((await badge(page).getAttribute("src"))!);
    const name = await page.locator("main h1").textContent();
    await page.getByRole("button", { name: "How to" }).click();
    await drawn(page.getByRole("dialog", { name: name! }).locator(".illustration img"));
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Skip exercise" }).click();
  }
  expect(seen.size).toBe(3);
});

test("a mobility session shows each drill's drawing", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page.getByRole("region", { name: "Mobility" }).getByRole("button", { name: /Morning mobility/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Start/ }).click();
  await drawn(badge(page));
  await page.getByRole("button", { name: "How to" }).click();
  await drawn(page.getByRole("dialog").locator(".illustration img"));
});

test("a cardio session shows the activity's drawing", async ({ page }) => {
  await onboard(page);
  const start = page.getByRole("button", { name: "Start workout" });
  const activity = page.getByRole("button", { name: "Walk", exact: true });
  await expect(start).toBeVisible();
  // Skip ahead to the week's cardio day.
  for (let i = 0; i < 7 && !(await activity.isVisible()); i++) {
    await page.getByRole("button", { name: /^Skip this/ }).click();
    await page.getByRole("button", { name: "Skip it" }).click();
    await page.waitForTimeout(300);
  }
  await start.click();
  await expect(page.getByRole("region", { name: "Segment timer" })).toBeVisible();
  await drawn(badge(page));
});
