import { expect, test, type Page } from "@playwright/test";
import { onboard, openSettings, pick } from "./helpers";

const field = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^${name}\\b`) });

async function aboutYou(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Set up my plan" }).click();
  await page.getByRole("group", { name: "Sex" }).getByRole("button", { name: "Male", exact: true }).click();
}

test("age, weight and height are wheels that scroll to a number", async ({ page }) => {
  await aboutYou(page);
  await expect(field(page, "Age")).toHaveText("Choose");
  await field(page, "Age").click();
  const wheel = page.getByRole("spinbutton", { name: "Age" });
  await expect(wheel).toHaveAttribute("aria-valuenow", "30");

  // Scrolled part of the way between rows, it settles on one, and the number is the one in the band.
  // Which of the two is the browser's choice: WebKit goes on in the direction of the scroll, Chromium to the nearest.
  await wheel.evaluate((el) => el.scrollBy({ top: el.querySelector(".wheel-row")!.getBoundingClientRect().height * 5.2 }));
  await expect
    .poll(() => wheel.evaluate((el) => {
      const mid = (x: Element) => x.getBoundingClientRect().top + x.getBoundingClientRect().height / 2;
      const band = mid(el.parentElement!.querySelector(".wheel-band")!);
      const inBand = [...el.querySelectorAll("[data-n]")].find((row) => Math.abs(mid(row) - band) < 2);
      const n = inBand?.getAttribute("data-n");
      return (n === "35" || n === "36") && n === el.getAttribute("aria-valuenow");
    }))
    .toBe(true);

  // A row above or below can be tapped, and arrow keys move one at a time.
  await page.keyboard.press("Home");
  await page.keyboard.type("35");
  await expect(wheel).toHaveAttribute("aria-valuenow", "35");
  await wheel.locator('[data-n="36"]').click();
  await expect(wheel).toHaveAttribute("aria-valuenow", "36");
  await page.keyboard.press("ArrowDown");
  await expect(wheel).toHaveAttribute("aria-valuetext", "35");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(field(page, "Age")).toHaveText("35");

  // Closed without Done, nothing changes.
  await field(page, "Age").click();
  await page.keyboard.press("ArrowUp");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(field(page, "Age")).toHaveText("35");

  const next = page.getByRole("button", { name: "Next" });
  await pick(page, "Weight", { Weight: 185 });
  await expect(next).toBeDisabled();
  await pick(page, "Height", { Feet: 6, Inches: 0 });
  await expect(field(page, "Height")).toHaveText("6 ft 0 in");
  await expect(next).toBeEnabled();

  // Changing units changes the numbers with them, and back.
  const units = page.getByRole("group", { name: "Units" });
  await units.getByRole("button", { name: "kg · cm" }).click();
  await expect(field(page, "Weight")).toHaveText("84 kg");
  await expect(field(page, "Height")).toHaveText("183 cm");
  await units.getByRole("button", { name: "lb · ft" }).click();
  await expect(field(page, "Height")).toHaveText("6 ft 0 in");
});

test("years later, the age has gone up", async ({ page }) => {
  await onboard(page);
  await page.clock.setFixedTime(new Date(Date.now() + 2 * 366 * 86_400_000));
  await page.reload();
  await openSettings(page, "Profile & equipment");
  await page.getByRole("button", { name: "Edit profile, schedule and equipment" }).click();
  await expect(field(page, "Age")).toHaveText("35");
});
