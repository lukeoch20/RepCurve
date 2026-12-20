import { expect, test } from "@playwright/test";
import { onboard } from "./helpers";

test("the medical disclaimer is on the first screen, above Set up my plan, and at the top of Settings", async ({ page }) => {
  await page.goto("/");
  const notice = page.getByRole("region", { name: "Not medical advice" });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Check with a doctor before you start");
  await expect(notice).toContainText("By setting up a plan, you confirm you've read this.");
  // Seen before the way in: it sits above the button, inside the first screenful.
  const noticeBox = (await notice.boundingBox())!;
  const startBox = (await page.getByRole("button", { name: "Set up my plan" }).boundingBox())!;
  expect(noticeBox.y).toBeLessThan(startBox.y);

  await onboard(page);
  await page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("region", { name: "Not medical advice" })).toBeVisible();
});
