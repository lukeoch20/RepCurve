import { expect, test, type Page } from "@playwright/test";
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
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: "Log set 1" }).first().click();
  await page.getByRole("button", { name: "Log set 1" }).first().click();
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await page.getByRole("button", { name: "Back to Today" }).click();
  await page.getByRole("button", { name: "Progress", exact: true }).click();

  const lift = page.getByRole("combobox", { name: "Lift" });
  await expect(lift).toBeVisible();
  for (const style of ["classic", "bluebird", "forge", "pixel", "gold", "diamond"]) {
    for (const theme of ["light", "dark"]) {
      await page.evaluate(([s, t]) => {
        if (s === "classic") document.documentElement.removeAttribute("data-style");
        else document.documentElement.setAttribute("data-style", s!);
        document.documentElement.setAttribute("data-theme", t!);
      }, [style, theme]);
      const { color, background } = await lift.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { color: cs.color, background: cs.backgroundColor };
      });
      expect(ratio(color, background), `${style} ${theme}: ${color} on ${background}`).toBeGreaterThanOrEqual(4.5);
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

/** Text whose contrast with what's behind it is under 3:1, the least WCAG allows for any text. */
const faint = (page: Page) =>
  page.evaluate(() => {
    const nums = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
    const lum = (c: number[]) => {
      const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    /** The colours behind an element: the nearest gradient's stops or solid background. */
    const behind = (el: Element | null): number[][] => {
      for (let e = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        // Layers with a size of their own are details (an underline, a cut corner), not what the text sits on.
        const sizes = cs.backgroundSize.split(", ");
        const layers = cs.backgroundImage.split(/, (?=[a-z-]*gradient\()/).filter((l, i) => l.includes("gradient") && sizes[i % sizes.length] === "auto");
        const stops = layers.flatMap((l) => l.match(/rgba?\([^)]+\)/g) ?? []).map(nums).filter((c) => c.length === 3 || c[3]! > 0.9);
        if (stops.length > 0) return stops;
        const bg = nums(cs.backgroundColor);
        if (bg.length === 3 || (bg[3] ?? 0) > 0.9) return [bg];
      }
      return [[255, 255, 255]];
    };
    return [...document.querySelectorAll("main :is(h1, h2, h3, p, span, b, button, li, a)")].flatMap((el) => {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (!own || el.closest(".sr-only, [aria-disabled=true], :disabled") || el.getBoundingClientRect().width === 0) return [];
      const text = lum(nums(getComputedStyle(el).color));
      const best = Math.max(...behind(el).map((b) => (Math.max(text, lum(b)) + 0.05) / (Math.min(text, lum(b)) + 0.05)));
      return best < 3 ? [`${best.toFixed(2)} ${el.textContent!.trim().slice(0, 40)}`] : [];
    });
  });

/** Every look, light and dark, on the screen as it stands. */
async function readableInEveryLook(page: Page, where: string) {
  for (const look of ["classic", "bluebird", "forge", "pixel", "gold", "diamond"]) {
    for (const theme of ["light", "dark"]) {
      await page.evaluate(([s, t]) => {
        if (s === "classic") document.documentElement.removeAttribute("data-style");
        else document.documentElement.setAttribute("data-style", s!);
        document.documentElement.setAttribute("data-theme", t!);
      }, [look, theme]);
      await expect.poll(() => faint(page), { message: `${where}, ${look} ${theme}`, timeout: 3_000 }).toEqual([]);
    }
  }
}

// The soreness question was white on ivory, and "Change" was blue on the blue header, in the default look.
test("everything on setup, a workout and the tabs can be read in every look", async ({ page }) => {
  await onboard(page, "/", undefined, "A little", async () => {
    await expect(page.getByRole("button", { name: /^Change equipment/ })).toBeVisible();
    await readableInEveryLook(page, "setup review");
  });
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: "Log set 1" }).first().click();
  await readableInEveryLook(page, "workout");
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await page.getByRole("button", { name: "Back to Today" }).click();
  await page.clock.setFixedTime(Date.now() + 86_400_000);
  await page.reload();
  await expect(page.getByText(/sore/i).first()).toBeVisible();
  await readableInEveryLook(page, "Today");
  for (const tab of ["Plan", "Progress", "Settings"]) {
    await page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: tab }).click();
    await readableInEveryLook(page, tab);
  }
});
