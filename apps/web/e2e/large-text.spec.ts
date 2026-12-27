import { expect, test, type Page } from "@playwright/test";
import { onboard } from "./helpers";

/** Numbers and units that run under a stepper's − or + button. */
const overlaps = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".stepper")].flatMap((s) => {
      const [less, more] = [...s.querySelectorAll("button")].map((b) => b.getBoundingClientRect());
      if (!less || !more) return [];
      return [...s.querySelectorAll(".value b, .value span")].flatMap((t) => {
        const range = document.createRange();
        range.selectNodeContents(t);
        const r = range.getBoundingClientRect();
        return r.left < less.right - 1 || r.right > more.left + 1 ? [t.textContent] : [];
      });
    }),
  );

// The iPhone app scales text by the size picked in iOS Settings, up to 160% (platform/native.ts); a browser can scale the root size.
for (const [name, css] of [
  ["text size", "html { -webkit-text-size-adjust: 160%; text-size-adjust: 160%; }"],
  ["root size", "html { font-size: 160%; }"],
] as const) {
  test(`logging a set and the rest timer hold up at 160% ${name} on a small phone`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await onboard(page, "/", undefined, "A little");
    await page.addStyleTag({ content: css });
    await page.getByRole("button", { name: "Start session" }).click();
    await expect(page.locator(".editor .stepper").first()).toBeVisible();
    expect(await overlaps(page)).toEqual([]);

    await page.getByRole("button", { name: "Done · set 1" }).first().click();
    const dock = page.locator(".dock-inner");
    await expect(dock).toBeVisible();
    expect(await overlaps(page)).toEqual([]);
    // Each timer button keeps its label on one line, inside the button, and all three share a row.
    const buttons = await dock.locator(".dock-actions button").evaluateAll((bs) => bs.map((b) => ({ top: Math.round(b.getBoundingClientRect().top), h: b.getBoundingClientRect().height, over: b.scrollWidth - b.clientWidth })));
    expect(new Set(buttons.map((b) => b.top)).size).toBe(1);
    for (const b of buttons) {
      expect(b.h).toBeLessThan(50);
      expect(b.over).toBeLessThanOrEqual(1);
    }
    // The timer leaves most of the screen to the workout.
    expect((await dock.boundingBox())!.height).toBeLessThan(667 / 4);
  });
}
