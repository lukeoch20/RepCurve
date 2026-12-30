import { expect, test, type Page } from "@playwright/test";
import { onboard, openLooks } from "./helpers";

type Mode = "Light" | "Dark" | "Match phone";
const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const look = (page: Page, name: string) => page.getByRole("group", { name: "Style" }).getByRole("button", { name: new RegExp(`^${name}`) });
const mode = (page: Page, m: Mode) => page.getByRole("group", { name: "Color mode" }).getByRole("button", { name: m, exact: true });
async function pick(page: Page, name: string, m: Mode) {
  await look(page, name).click();
  await mode(page, m).click();
}
async function expectChosen(page: Page, name: string, m: Mode) {
  await expect(look(page, name)).toHaveAttribute("aria-pressed", "true");
  await expect(mode(page, m)).toHaveAttribute("aria-pressed", "true");
}
const titleFont = (page: Page) => page.getByRole("heading", { name: "Appearance" }).evaluate((h) => getComputedStyle(h).fontFamily);

// Every look, in RepCurve Test: there they're all open, while in RepCurve most are earned (looks.spec.ts).
test("Fieldhouse light is the default look; Appearance lists each look once and asks light or dark", async ({ page }) => {
  await onboard(page, "/test/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-style", "bluebird");
  await expect(html).toHaveAttribute("data-theme", "light");
  expect(await background(page)).toBe("rgb(252, 245, 229)");

  await openLooks(page);
  await expect(page.getByRole("group", { name: "Style" }).getByRole("button")).toHaveCount(6);
  await expectChosen(page, "Fieldhouse", "Light");
  // Each look says what it was called before the redesign.
  await expect(look(page, "Fieldhouse")).toContainText("Bluebird");

  // Each look, light then dark: applied at once, in its own colours, and kept after a reload.
  const seen = new Set<string>();
  for (const [name, id] of [["Fieldhouse", "bluebird"], ["Foundry", "forge"], ["Arcade", "pixel"], ["Gold Cup", "gold"], ["Diamond", "diamond"]] as const) {
    for (const m of ["Light", "Dark"] as const) {
      await pick(page, name, m);
      await expect(html).toHaveAttribute("data-style", id);
      await expect(html).toHaveAttribute("data-theme", m.toLowerCase());
      seen.add(await background(page));
    }
    await page.reload();
    await openLooks(page);
    await expect(html).toHaveAttribute("data-style", id);
    await expectChosen(page, name, "Dark");
    expect(await titleFont(page)).toContain(id === "gold" ? "Fraunces" : "Barlow Condensed");
  }
  expect(seen.size).toBe(10);

  // Clubhouse: light or dark whatever the phone says, or matching the phone.
  await pick(page, "Clubhouse", "Light");
  await expect(html).not.toHaveAttribute("data-style", /./);
  await expect(html).toHaveAttribute("data-theme", "light");
  expect(await titleFont(page)).toContain("Fraunces");
  const light = await background(page);
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await background(page)).toBe(light);
  await pick(page, "Clubhouse", "Dark");
  await page.emulateMedia({ colorScheme: "light" });
  const dark = await background(page);
  expect(dark).not.toBe(light);
  await pick(page, "Clubhouse", "Match phone");
  await expect(html).not.toHaveAttribute("data-theme", /./);
  expect(await background(page)).toBe(light);
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await background(page)).toBe(dark);
  await page.reload();
  await openLooks(page);
  await expect(html).not.toHaveAttribute("data-style", /./);
  await expectChosen(page, "Clubhouse", "Match phone");
});

test("the workout header is a dark band, and Today's card is gold", async ({ page }) => {
  await onboard(page);
  const colour = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await colour(".hero")).toBe("rgb(255, 189, 33)");
  await page.getByRole("button", { name: "Start workout" }).click();
  expect(await colour(".runner-head")).toBe("rgb(20, 46, 64)");
});
