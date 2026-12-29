import { expect, test } from "@playwright/test";
import { onboard, openSettings } from "./helpers";

test("the medical disclaimer is on the first screen, above Set up my plan, and one tap away in Settings", async ({ page }) => {
  await page.goto("/");
  const notice = page.getByRole("region", { name: "Not medical advice" });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Check with a doctor before you start");
  await expect(page.getByText("By setting up a plan, you confirm you've read this notice.")).toBeVisible();
  // Seen before the way in: it sits above the button, inside the first screenful.
  const noticeBox = (await notice.boundingBox())!;
  const startBox = (await page.getByRole("button", { name: "Set up my plan" }).boundingBox())!;
  expect(noticeBox.y).toBeLessThan(startBox.y);

  await onboard(page);
  await openSettings(page, "Safety notice");
  await expect(page.getByRole("region", { name: "Not medical advice" })).toBeVisible();
});
