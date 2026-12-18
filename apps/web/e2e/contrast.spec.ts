import { expect, test } from "@playwright/test";
import { onboard } from "./helpers";

/** WCAG contrast ratio between two computed rgb()/rgba() colours (alpha ignored; fields here are opaque). */
function ratio(a: string, b: string): number {
  const lum = (c: string) => {
    const [r, g, bl] = c.match(/[\d.]+/g)!.slice(0, 3).map((v) => {
      const s = Number(v) / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// RC-03: in Bluebird Light the Lift picker inherited the header band's white text onto its ivory field.
test("the selected lift on Progress is readable in every look, light and dark", async ({ page }) => {
  await onboard(page, "/test/");
  await page.getByRole("button", { name: "Start session" }).click();
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Progress" }).click();

  const lift = page.getByRole("combobox", { name: "Lift" });
  await expect(lift).toBeVisible();
  for (const style of ["", "bluebird", "forge", "pixel", "gold", "diamond"]) {
    for (const theme of ["light", "dark"]) {
      await page.evaluate(([s, t]) => {
        if (s) document.documentElement.setAttribute("data-style", s!);
        else document.documentElement.removeAttribute("data-style");
        document.documentElement.setAttribute("data-theme", t!);
      }, [style, theme]);
      const { color, background } = await lift.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { color: cs.color, background: cs.backgroundColor };
      });
      expect(ratio(color, background), `${style || "classic"} ${theme}: ${color} on ${background}`).toBeGreaterThanOrEqual(4.5);
    }
  }

  // Changing the lift changes both the name shown and the chart.
  const options = await lift.locator("option").allInnerTexts();
  expect(options.length).toBeGreaterThan(1);
  const chart = page.getByRole("img", { name: new RegExp(`^${esc(options[0]!)}:`) });
  await expect(chart).toBeVisible();
  await lift.selectOption({ label: options[1]! });
  await expect(lift.locator("option:checked")).toHaveText(options[1]!);
  await expect(page.getByRole("img", { name: new RegExp(`^${esc(options[1]!)}:`) })).toBeVisible();
});
