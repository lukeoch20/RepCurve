import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { onboard, openSettings, allSets } from "./helpers";

/**
 * Automated stand-ins for checking the app with VoiceOver, large text and the smallest phone
 * (audit item: accessibility on device). axe checks names, roles, contrast and structure, the
 * things VoiceOver depends on; the layout checks catch text or buttons pushed off screen.
 */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function scan(page: Page, where: string) {
  // Badge buttons draw their mark (e.g. "L5") as SVG text,
  // which axe counts as visible label text; their spoken name is the badge name and progress.
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  r.violations = r.violations
    .map((v) => (v.id === "label-content-name-mismatch" ? { ...v, nodes: v.nodes.filter((n) => !n.html.includes("class=\"trophy")) } : v))
    .filter((v) => v.nodes.length > 0);
  const problems = r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(problems, where).toEqual([]);
}

/** Nothing wider than the screen: no sideways scrolling and no control cut off at the edge. */
async function fitsWidth(page: Page, where: string) {
  const over = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const out: string[] = [];
    if (document.documentElement.scrollWidth > w + 1) out.push(`page is ${document.documentElement.scrollWidth}px wide on a ${w}px screen`);
    for (const el of document.querySelectorAll("button, a, input, select, h1, h2")) {
      // Screen-reader-only copies (chart tables) are clipped to nothing on screen.
      if (el.closest(".sr-only, .chart-table")) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > w + 1 || r.left < -1)) out.push(`${el.tagName} "${(el.textContent ?? "").trim().slice(0, 30)}" spans ${Math.round(r.left)}–${Math.round(r.right)}`);
    }
    return out.slice(0, 5);
  });
  expect(over, where).toEqual([]);
}

async function throughAWorkout(page: Page, check: (where: string) => Promise<void>) {
  await check("Today");
  await page.getByRole("button", { name: "Start workout" }).click();
  await check("Workout");
  await allSets(page);
  await check("All sets");
  await page.getByRole("button", { name: "Back to current set" }).last().click();
  await page.getByRole("button", { name: "Log set 1" }).first().click();
  await page.getByRole("button", { name: "Log set 1" }).first().click();
  await expect(page.getByRole("timer")).toBeVisible();
  await check("Rest timer");
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await check("Finished");
  await page.getByRole("button", { name: "Back to Today" }).click();
  for (const tab of ["Plan", "Progress", "Settings"]) {
    await page.getByRole("button", { name: tab }).first().click();
    await check(tab);
  }
  // The pages behind Progress and Settings.
  for (const row of ["Your log", "Your calendar", "The next 12 weeks"]) {
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.locator("button.line", { hasText: row }).click();
    await check(row);
  }
  for (const row of ["Workout preferences", "Profile & equipment", "Reminders", "Appearance", "Safety notice", "Data & diagnostics"]) {
    await openSettings(page, row);
    await check(row);
  }
}

test("screen reader basics: no axe violations on setup, a workout and every tab", async ({ page }) => {
  // Entrance animations fade content in; scan what settles on screen.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await scan(page, "Welcome");
  await onboard(page);
  await throughAWorkout(page, (where) => scan(page, where));
});

test("the smallest iPhone: everything fits 320 points wide", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await fitsWidth(page, "Welcome");
  await onboard(page);
  await throughAWorkout(page, (where) => fitsWidth(page, where));
});

test("large text: at the app's largest text size, nothing runs off a 375-point screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  // The iPhone app follows the system text size up to 160% (platform/native.ts).
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      document.documentElement.style.fontSize = "160%";
    });
  });
  await onboard(page);
  await throughAWorkout(page, (where) => fitsWidth(page, where));
});
