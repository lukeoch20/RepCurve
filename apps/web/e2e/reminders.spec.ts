import { expect, test } from "@playwright/test";
import { onboard, openSettings } from "./helpers";

test("reminders: pick training days and add them to the calendar as one repeating event", async ({ page }) => {
  await onboard(page);
  await openSettings(page, "Reminders");
  const days = page.getByRole("group", { name: "Training days" });
  await expect(days).toBeVisible();
  // Start from Monday, Wednesday and Saturday.
  for (const d of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) {
    const chip = days.getByRole("button", { name: d });
    const want = ["Mon", "Wed", "Sat"].includes(d);
    if ((await chip.getAttribute("aria-pressed")) !== String(want)) await chip.click();
  }
  await page.getByLabel("Reminder time").fill("18:30");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Add to my calendar" }).click()]);
  // The tests run as an iPhone, where the calendar file is opened (Safari then offers Add All).
  // Chromium names the file; WebKit opens it unnamed, so the check is on what's inside.
  if (download.suggestedFilename()) expect(download.suggestedFilename()).toMatch(/\.ics$/);
  const ics = await (await download.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString("utf8"));
  expect(ics).toMatch(/^BEGIN:VCALENDAR/);
  expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,WE,SA");
  expect(ics).toMatch(/DTSTART:\d{8}T183000/);
  await expect(page.getByText("Added for Mon, Wed, Sat at 18:30.")).toBeVisible();
});

test("reminders: the time box fits the screen", async ({ page }) => {
  await onboard(page);
  await openSettings(page, "Reminders");
  const time = page.getByLabel("Reminder time");
  // Only iOS widens a time box, and only while it keeps its native appearance, which no test browser
  // reproduces. So check the appearance is off as well as the layout.
  await expect(time).toHaveCSS("appearance", "none");
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    const box = (await time.boundingBox())!;
    const button = (await page.getByRole("button", { name: "Add to my calendar" }).boundingBox())!;
    expect(box.x, `left edge at ${width}`).toBeCloseTo(button.x, 0);
    expect(box.width, `width at ${width}`).toBeCloseTo(button.width, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `no sideways scroll at ${width}`).toBeLessThanOrEqual(width);
  }
});
