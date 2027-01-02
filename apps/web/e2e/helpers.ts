import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Set up a new user: 33-year-old man, never trained, 10–30 lb dumbbells, treadmill and ab roller.
 * In RepCurve by default, or in RepCurve Test with "/test/". The split is the recommended full
 * body unless `split` names another, e.g. "Push / Pull" for tests written around push and pull days.
 * Someone new does one set of each exercise in their first session; `experience` "A little" does several.
 * `onReview` runs on the last setup screen, before training starts.
 */
export async function onboard(page: Page, app: "/" | "/test/" = "/", split?: "Push / Pull", experience: "New to it" | "A little" = "New to it", onReview?: () => Promise<void>) {
  await page.goto(app);
  await page.getByRole("button", { name: "Set up my plan" }).click();
  await page.getByRole("group", { name: "Sex" }).getByRole("button", { name: "Male", exact: true }).click();
  await fillBody(page, { Age: 33, Weight: 185, Feet: 5, Inches: 10 });
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: new RegExp(experience) }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("80 minutes")).toBeVisible();
  if (split) {
    await page.getByRole("button", { name: "Change" }).click();
    await page.getByRole("group", { name: "Split" }).getByRole("button", { name: /^Push \/ Pull Push day/ }).click();
  }
  await page.getByRole("button", { name: "Next" }).click();
  // Where: at home, picked to start.
  await expect(page.getByRole("group", { name: "Where you train" }).getByRole("button", { name: /At home/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Next" }).click();
  const weights = page.getByRole("group", { name: "Dumbbell weights" });
  for (const w of ["10", "15", "20", "25", "30"]) await weights.getByRole("button", { name: w, exact: true }).click();
  await page.getByRole("switch", { name: "Treadmill" }).check();
  await page.getByRole("switch", { name: "Ab roller" }).check();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/First session/)).toBeVisible();
  await onReview?.();
  await page.getByRole("button", { name: "Start training" }).click();
}

/** A 70-year-old who has never trained, set up through the first screens. */
export async function setUpAt70(page: Page, path = "/"): Promise<void> {
  await page.goto(path);
  await page.getByRole("button", { name: "Set up my plan" }).click();
  await page.getByRole("group", { name: "Sex" }).getByRole("button", { name: "Female", exact: true }).click();
  await fillBody(page, { Age: 70, Weight: 150, Feet: 5, Inches: 5 });
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /New to it/ }).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("group", { name: "Dumbbells" }).getByRole("button", { name: "None" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Start training" }).click();
}

/** Settings, opened at its list or at one of its pages. */
export async function openSettings(page: Page, row?: string): Promise<void> {
  await page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Settings", exact: true }).click();
  if (row) await page.locator("button.line", { hasText: row }).first().click();
}

/** The Collection list on the Appearance page, from anywhere with the tab bar. */
export const openLooks = (page: Page): Promise<void> => openSettings(page, "Appearance");

/**
 * Log the set that's up (or the one `button` finds), then answer what it had left. With no answer the
 * question is closed, which leaves it blank. The rest pop-up that follows is hidden, so its countdown
 * carries on in the card on the screen; `rest: "keep"` leaves it up.
 */
export async function logSet(page: Page, answer?: "0" | "1" | "2" | "3+", button: Locator = page.getByRole("button", { name: /^Log set \d+$/ }).first(), rest: "hide" | "keep" = "hide"): Promise<void> {
  await button.click();
  const ask = page.getByRole("dialog", { name: /^(Reps|Seconds) in reserve$/ });
  await ask.getByRole("button", { name: answer ?? "Close", exact: true }).click();
  await expect(ask).toHaveCount(0);
  if (rest === "hide") await hideRest(page);
}

/** The pop-up that counts down a rest or a switch between sets. */
export const restSheet = (page: Page): Locator => page.getByRole("dialog", { name: /^(Rest|Switch exercises)$/ });

/** Hide the rest pop-up if it's up. It opens with the closing of whatever was before it, so there's nothing to wait for. */
export async function hideRest(page: Page): Promise<void> {
  if (await restSheet(page).isVisible()) await restSheet(page).getByRole("button", { name: "Hide timer" }).click();
  await expect(restSheet(page)).toHaveCount(0);
}

/** During a workout: every exercise with its sets, instead of the one set up next. */
export async function allSets(page: Page): Promise<void> {
  await page.getByRole("button", { name: "All sets" }).click();
  await page.getByRole("heading", { name: "All sets" }).waitFor();
}

/** Open a field's wheel, turn each column to a number by typing it, and tap Done. */
export async function pick(page: Page, field: string, columns: Record<string, number>): Promise<void> {
  await page.getByRole("button", { name: new RegExp(`^${field}\\b`) }).click();
  const sheet = page.getByRole("dialog", { name: field });
  for (const [name, n] of Object.entries(columns)) {
    const wheel = sheet.getByRole("spinbutton", { name });
    await wheel.focus();
    await page.keyboard.type(String(n));
    await expect(wheel).toHaveAttribute("aria-valuenow", String(n));
  }
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toBeHidden();
}

/** Age, weight and height on "About you". */
export async function fillBody(page: Page, b: { Age: number; Weight: number } & ({ Feet: number; Inches: number } | { Height: number })): Promise<void> {
  const { Age, Weight, ...height } = b;
  await pick(page, "Age", { Age });
  await pick(page, "Weight", { Weight });
  await pick(page, "Height", height);
}
