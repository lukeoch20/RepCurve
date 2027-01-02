import { expect, test, type Page } from "@playwright/test";
import { logSet, onboard, openSettings, pick } from "./helpers";

const DAY = 86_400_000;
const LB = 0.45359237;

async function finishOne(page: Page) {
  await page.getByRole("button", { name: "Start workout" }).click();
  await logSet(page, "2");
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await page.getByRole("button", { name: "Back to Today" }).click();
}

/** Twelve weeks of training, three times a week, put in through a backup: lifts up a quarter, 185 lb down to 176. */
async function twelveWeeks(page: Page) {
  await finishOne(page);
  await openSettings(page, "Data & diagnostics");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export backup" }).click()]);
  const backup = JSON.parse(await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8")));
  const now = Date.now();
  const from = now - 84 * DAY;
  const one = backup.history[0];
  const start: [string, number | null, number][] = [["goblet_squat", 25, 10], ["db_floor_press", 20, 9], ["one_arm_db_row", 25, 10], ["db_rdl", 20, 10], ["push_up", null, 10]];
  backup.core.startedAt = new Date(from - DAY).toISOString();
  backup.core.nextIndex = 36;
  backup.core.weights = [0, 3, 6, 9].map((w, i) => ({ at: from + (w * 7 - (i ? 0 : 1)) * DAY, kg: (185 - i * 3) * LB }));
  backup.core.profile.bodyweightKg = 176 * LB;
  backup.history = Array.from({ length: 36 }, (_, i) => {
    const at = Math.round(from + (i * 7 * DAY) / 3);
    const sets = start.map(([exerciseId, load, reps], k) => {
      const gain = 1 + (0.25 * i) / 35 + 0.02 * Math.sin(i * 2 + k);
      return { ...one.sets[0], exerciseId, slot: `A.${k}`, setIndex: 0, loadKg: load && load * LB * gain, reps: load ? reps : Math.round(reps * gain * 1.2), rir: 2, feel: "right", at };
    });
    return { ...one, id: `seed-${i}`, index: i, activeMinutes: 20, startedAt: at - 20 * 60_000, finishedAt: at, sets, deload: false, comeback: false };
  });
  await page.locator('input[type="file"][accept*="json"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await page.locator(".banner").filter({ hasText: "Replace everything with this backup?" }).getByRole("button", { name: "Replace" }).click();
  await page.getByRole("button", { name: "Progress", exact: true }).click();
}

const card = (page: Page) => page.getByRole("region", { name: "Overall strength" });

test("until there's a score, the card says how it starts and stays under the lifts", async ({ page }) => {
  await onboard(page);
  await finishOne(page);
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(card(page)).toContainText("It starts after two sessions");
  await expect(page.locator("section.card").first()).toHaveAccessibleName("Strength trend");
});

test("overall strength comes first on Progress and follows body weight", async ({ page }) => {
  await onboard(page);
  await twelveWeeks(page);
  await expect(page.locator("section.card").first()).toHaveAccessibleName("Overall strength");
  const number = card(page).locator(".hero-num");
  const before = parseInt(await number.innerText());
  expect(before).toBeGreaterThan(15);
  await expect(card(page)).toContainText(/Your lifts improved \d+% while your body weight decreased 5%\./);
  if (process.env["SHOTS"]) {
    for (const theme of ["dark", "light"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await page.screenshot({ path: `${process.env["SHOTS"]}/${theme}.png` });
    }
    await card(page).getByRole("button", { name: "How your score works" }).click();
    await card(page).getByRole("button", { name: "Which exercises and sets count?" }).click();
    await card(page).screenshot({ path: `${process.env["SHOTS"]}/fold.png` });
  }

  // A new weight moves the score straight away; a wrong one is refused.
  await card(page).getByRole("button", { name: "Update body weight" }).click();
  const sheet = page.getByRole("dialog", { name: "Body weight" });
  await sheet.getByLabel("Weight today (lb)").fill("12");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("alert")).toHaveText("Enter a weight from 60 to 700 lb.");
  if (process.env["SHOTS"]) await page.screenshot({ path: `${process.env["SHOTS"]}/sheet.png` });
  await sheet.getByLabel("Weight today (lb)").fill("165.5");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(card(page)).toContainText("165.5 lb");
  expect(parseInt(await number.innerText())).toBeGreaterThan(before);

  // Changing something else in setup leaves the exact weight alone.
  await openSettings(page, "Profile & equipment");
  await page.getByRole("button", { name: "Edit profile, schedule and equipment" }).click();
  await pick(page, "Age", { Age: 34 });
  for (const save = page.getByRole("button", { name: "Save changes" }); !(await save.isVisible()); ) await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(card(page)).toContainText("165.5 lb");
});
