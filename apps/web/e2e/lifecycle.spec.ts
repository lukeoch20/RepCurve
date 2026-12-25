import { expect, test, type Page } from "@playwright/test";
import { onboard } from "./helpers";

/**
 * The phone lifecycle, simulated (RC-07): stands in for locking the phone mid-rest, taking a
 * call, force-quitting and training offline. CI runs it on WebKit, the iPhone's engine, too.
 *
 * Locking or switching apps suspends the page: no timers run, then the clock has moved on.
 * `suspend` reproduces that by hiding the page and moving the clock without running timers.
 */
async function suspend(page: Page, ms: number) {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
  });
  const now = await page.evaluate(() => Date.now());
  await page.clock.setSystemTime(now + ms);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.runFor(1100);
}

const restLeft = async (page: Page) => {
  const label = (await page.getByRole("button", { name: /^\d+:\d\d Rest timer/ }).getAttribute("aria-label")) ?? "";
  const [m, s] = label.match(/(\d+):(\d\d)/)!.slice(1).map(Number);
  return m! * 60 + s!;
};
const progress = (page: Page) => page.getByText(/^\d+ of \d+ sets$/);

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-14T08:00:00") });
});

test("rest keeps time through a locked phone, a call and a force-quit, without losing or doubling sets", async ({ page, context }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start session" }).click();
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await expect(page.getByRole("timer")).toContainText("Rest");
  await expect(progress(page)).toHaveText(/^2 of/);
  const start = await restLeft(page);
  expect(start).toBeGreaterThanOrEqual(55);

  // Locked for 20 seconds: the timer shows the time that really passed.
  await suspend(page, 20_000);
  expect(await restLeft(page)).toBeGreaterThanOrEqual(start - 22);
  expect(await restLeft(page)).toBeLessThanOrEqual(start - 20);

  // A five-second call: nothing logged twice or lost.
  await suspend(page, 5_000);
  await expect(progress(page)).toHaveText(/^2 of/);

  // Force-quit and reopen ten seconds later: the session and the rest carry on.
  const before = await restLeft(page);
  const quitAt = await page.evaluate(() => Date.now());
  await page.close();
  const reopened = await context.newPage();
  await reopened.clock.install({ time: quitAt + 10_000 });
  await reopened.goto("/");
  await expect(progress(reopened)).toHaveText(/^2 of/);
  await expect(reopened.getByRole("timer")).toContainText("Rest");
  expect(await restLeft(reopened)).toBeGreaterThanOrEqual(before - 11);
  expect(await restLeft(reopened)).toBeLessThanOrEqual(before - 9);

  // Back after the rest ended while away: it says so, once.
  await suspend(reopened, 120_000);
  await expect(reopened.getByRole("timer")).toContainText("Rest over");
  await reopened.getByRole("button", { name: /^Done · set \d+$/ }).first().click();
  await expect(progress(reopened)).toHaveText(/^3 of/);
});

test("a set logged offline is kept through a reload and after reconnecting", async ({ page, context, browserName }) => {
  await onboard(page);
  // The service worker has the app cached once it's ready.
  await page.evaluate(async () => {
    await navigator.serviceWorker?.ready;
  });
  await page.getByRole("button", { name: "Start session" }).click();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await expect(progress(page)).toHaveText(/^1 of/);
  // Reloading with no network runs from the service worker's cache. Playwright's WebKit can't
  // reload while offline (an internal error), so there the set is checked after reconnecting.
  if (browserName !== "webkit") {
    await page.reload();
    await expect(progress(page)).toHaveText(/^1 of/);
  }
  await context.setOffline(false);
  await page.reload();
  await expect(progress(page)).toHaveText(/^1 of/);
});
