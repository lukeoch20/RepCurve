import { expect, test, type Page } from "@playwright/test";
import { onboard, openSettings, allSets } from "./helpers";

/** As if every exercise done so far had enough good sessions, a month back, to be ready for a test set. */
async function readyToTest(page: Page) {
  await page.evaluate(async () => {
    for (const { name } of await indexedDB.databases()) {
      if (!name || name.endsWith("-safety")) continue;
      const db = await new Promise<IDBDatabase>((ok, no) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => ok(r.result);
        r.onerror = () => no(r.error);
      });
      if (db.objectStoreNames.contains("data")) {
        await new Promise<void>((ok, no) => {
          const t = db.transaction("data", "readwrite");
          const store = t.objectStore("data");
          const get = store.get("core");
          get.onsuccess = () => {
            const core = get.result;
            for (const p of Object.values(core.state.exercises) as Record<string, unknown>[]) {
              p["cleanCount"] = 3;
              p["firstCleanAt"] = Date.now() - 30 * 86_400_000;
            }
            store.put(core, "core");
          };
          t.oncomplete = () => ok();
          t.onerror = () => no(t.error);
        });
      }
      db.close();
    }
  });
  await page.reload();
}

async function finish(page: Page) {
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await page.getByRole("button", { name: "Back to Today" }).click();
}

test("What RepCurve knows: what hurt, what was swapped and working weights, each with a fix", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Start workout" }).click();

  // Swap the first exercise out for good, then flag the next one as hurting the knee.
  await page.getByRole("button", { name: "Swap" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Swap exercise" });
  const swappedOut = (await sheet.getByText(/^Replacing /).textContent())!.replace(/^Replacing /, "");
  await sheet.getByRole("group", { name: "Why swap" }).getByRole("button", { name: "Don't like it" }).click();
  await sheet.locator(".swap-list .line").first().click();
  await page.getByRole("button", { name: "Log set 1" }).first().click();
  await page.getByRole("button", { name: "It hurt" }).first().click();
  await page.getByRole("group", { name: "Where it hurt" }).getByRole("button", { name: "Knee" }).click();
  await page.getByRole("button", { name: "Continue without this exercise" }).click();
  // The rest go fine.
  while (await page.getByRole("button", { name: /^Log set \d+$/ }).count()) await page.getByRole("button", { name: /^Log set \d+$/ }).click();
  await finish(page);

  await openSettings(page, "Profile & equipment");
  await page.getByRole("button", { name: /^What RepCurve knows about you/ }).click();
  await expect(page.getByRole("heading", { name: "What RepCurve knows" })).toBeVisible();
  await expect(page.getByText(/Started as: Beginner/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Sets each week" })).toContainText("Quads");

  const pain = page.getByRole("region", { name: "Pain" });
  await expect(pain).toContainText("Knee");
  await expect(pain).toContainText("Lifts after 2 pain-free sessions or 6 weeks");
  await pain.getByRole("button", { name: "Knee: it's fine now" }).click();
  await expect(page.getByRole("status")).toContainText("your knee is fine now");
  await expect(pain).toContainText("Nothing flagged right now.");

  const swaps = page.getByRole("region", { name: "Exercises you swapped out" });
  await expect(swaps).toContainText(swappedOut);
  await expect(swaps).toContainText("You don't like it.");
  await swaps.getByRole("button", { name: `${swappedOut}: bring it back` }).click();
  await expect(page.getByRole("status")).toContainText(`${swappedOut} is back in your plan.`);
  await expect(swaps).toContainText("Nothing to remember yet.");

  // A test set has to be earned: three good sessions over at least a week.
  const weights = page.getByRole("region", { name: "Working weights" });
  await expect(weights.getByRole("button", { name: /^Re-test / })).toHaveCount(0);
  await readyToTest(page);
  await openSettings(page, "Profile & equipment");
  await page.getByRole("button", { name: /^What RepCurve knows about you/ }).click();
  const retest = weights.getByRole("button", { name: /^Re-test / }).first();
  const name = (await retest.getAttribute("aria-label"))!.replace(/^Re-test /, "");
  await retest.click();
  await expect(page.getByRole("status")).toContainText(`Next time, ${name} starts with a test set.`);
  await expect(weights).toContainText("Re-testing on your next full session");
  await expect(weights.getByRole("button", { name: `Re-test ${name}` })).toHaveCount(0);

  // The corrections are saved: they're still there after a reload.
  await page.reload();
  await openSettings(page, "Profile & equipment");
  await page.getByRole("button", { name: /^What RepCurve knows about you/ }).click();
  await expect(page.getByRole("region", { name: "Pain" })).toContainText("Nothing flagged right now.");
  await expect(page.getByRole("region", { name: "Working weights" })).toContainText("Re-testing on your next full session");

  // Back, and in from Progress too.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await page.getByRole("button", { name: /^What RepCurve knows about you/ }).click();
  await expect(page.getByRole("heading", { name: "What RepCurve knows" })).toBeVisible();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start workout" })).toBeVisible();
});

test("Still sore: asked before a session that works the same muscles, and very sore means a set fewer", async ({ page }) => {
  // Soreness takes hours to come on, so the next session is the next morning.
  await page.clock.install({ time: new Date("2026-10-05T07:00:00") });
  await onboard(page, "/", "Push / Pull", "A little");
  // No session yet: nothing to ask.
  await expect(page.getByRole("heading", { name: /Still sore/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Start workout" }).click();
  // Push day: a set of push-ups and a set of goblet squats (quads and glutes).
  await page.getByRole("button", { name: "Log set 1" }).first().click();
  await page.getByRole("button", { name: "Log set 1" }).first().click();
  await finish(page);

  // Pull day's deadlift works the glutes again. Nothing is asked straight after the session...
  await expect(page.getByRole("heading", { name: "Pull day" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Still sore/ })).toHaveCount(0);
  // ...but the next morning it is.
  await page.clock.fastForward("24:00:00");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  const check = page.getByRole("region", { name: "Still sore from yesterday's session?" });
  await expect(check).toContainText("Today works your glutes again.");
  const lineup = page.locator(".lineup");
  const rdl = lineup.locator(".lineup-item", { hasText: "Romanian deadlift" });
  await expect(rdl).toContainText("3 ×");
  const curl = lineup.locator(".lineup-item", { hasText: "Dumbbell curl" });
  const curlSets = (await curl.textContent())!.match(/\d+ ×/)![0];

  await check.getByRole("group", { name: "How sore" }).getByRole("button", { name: "A bit" }).click();
  await expect(check).toContainText("The plan stays as it is");
  await expect(rdl).toContainText("3 ×");

  await check.getByRole("group", { name: "How sore" }).getByRole("button", { name: "Very" }).click();
  await expect(check.getByRole("status")).toHaveText(/Glutes still very sore: one set fewer of Dumbbell Romanian deadlift, at the same weight today\./);
  await expect(rdl).toContainText("2 ×");
  // Other exercises are as planned.
  await expect(curl).toContainText(curlSets);

  // The answer is kept (asked once), and the session starts with it.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(page.getByRole("region", { name: /Still sore/ }).getByRole("button", { name: "Very" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Start workout" }).click();
  await allSets(page);
  await expect(page.locator("article.block", { hasText: "Romanian deadlift" }).locator(".block-target").first()).toContainText("2 sets");
  await page.getByRole("button", { name: "Back to current set" }).last().click();
  await page.getByRole("button", { name: "Log set 1" }).first().click();
  await finish(page);

  // The profile learned it.
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await page.getByRole("button", { name: /^What RepCurve knows about you/ }).click();
  await expect(page.getByRole("region", { name: "Soreness" })).toContainText("Glutes");
  await expect(page.getByRole("region", { name: "Soreness" })).toContainText("Last time: very sore");
});
