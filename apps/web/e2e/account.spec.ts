import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { onboard, setUpAt70 } from "./helpers";

/** A pretend account server, kept outside the browser so it outlives a "deleted" app. */
const URL_ = "https://accounts.example.test";
class Server {
  copy: { rev: number; core: unknown; sessions: { id: string }[] } | null = null;
  username: string | null = null;
  down = false;
  deleted = false;
  async attach(context: BrowserContext, required: boolean) {
    await context.addInitScript(({ url, required }) => {
      localStorage.setItem("repcurve-test.cloudConfig", JSON.stringify({ url, required, key: "sb_publishable_test", demo: "review@example.com" }));
      for (const k of ["repcurve-test.tips"]) localStorage.setItem(k, JSON.stringify({ off: true, seen: [] }));
      localStorage.setItem("repcurve-test.pats", "off");
    }, { url: URL_, required });
    await context.route(`${URL_}/**`, async (route) => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      const req = route.request();
      if (this.down) return route.abort();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers });
      const path = new URL(req.url()).pathname;
      const body = (req.postDataJSON() ?? {}) as { token: string; password?: string; email: string; p_username: string; p_expected: number; p_core: unknown; p_sessions: { id: string }[]; p_replace: boolean };
      const json = (v: unknown, status = 200) => route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(v) });
      const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
      if (path === "/auth/v1/otp") return json({});
      if (path === "/auth/v1/verify" || path === "/auth/v1/token") {
        if (path.endsWith("token") && body.password !== "24681357") return json({ code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
        if (path.endsWith("verify") && body.token !== "123456") return json({ code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" }, 403);
        const exp = Math.floor(Date.now() / 1000) + 3600;
        return json({ access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: "u1", exp })}.c2ln`, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: "u1", email: body.email, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-12-29T00:00:00Z" } });
      }
      if (path === "/auth/v1/logout") return route.fulfill({ status: 204, headers });
      switch (path.replace("/rest/v1/rpc/", "")) {
        case "my_username": return json(this.username);
        case "set_username":
          if (body.p_username === "taken") return json("taken");
          this.username = body.p_username;
          return json("ok");
        case "training_rev": return json(this.copy?.rev ?? 0);
        case "load_training": return json(this.copy);
        case "save_training": {
          if ((this.copy?.rev ?? 0) !== body.p_expected) return json(null);
          const all = new Map((body.p_replace ? [] : (this.copy?.sessions ?? [])).map((s) => [s.id, s]));
          for (const s of body.p_sessions) all.set(s.id, s);
          this.copy = { rev: body.p_expected + 1, core: body.p_core, sessions: [...all.values()] };
          return json(this.copy.rev);
        }
        case "delete_account":
          Object.assign(this, { copy: null, username: null, deleted: true });
          return json(null);
      }
      return json({ message: "unknown" }, 404);
    });
  }
}
async function newPhone(browser: Browser, server: Server, required = false): Promise<Page> {
  const context = await browser.newContext({ serviceWorkers: "block" });
  await server.attach(context, required);
  const page = await context.newPage();
  if (!required) {
    // Straight past the account screen, for tests that sign in later from Settings.
    await page.goto("/test/");
    await page.getByRole("button", { name: "Not now" }).click();
  }
  return page;
}
async function signIn(page: Page) {
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Email", { exact: true }).fill("Ann@Example.com ");
  await expect(sheet.getByRole("button", { name: "Email me a code" })).toBeDisabled();
  await sheet.getByRole("switch", { name: "Store my data in my account" }).check();
  await sheet.getByRole("button", { name: "Email me a code" }).click();
  await expect(sheet.getByText("ann@example.com")).toBeVisible();
  await sheet.getByLabel("Code").fill("123456");
  await sheet.getByRole("button", { name: "Sign in", exact: true }).click();
}
async function workout(page: Page) {
  await page.getByRole("button", { name: "Start session" }).click();
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await page.getByRole("button", { name: "Done · set 1" }).first().click();
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await page.getByRole("button", { name: "Done" }).click();
}

test("create an account, delete the app, sign in with the same email: the workouts are back", async ({ browser }) => {
  const server = new Server();
  const first = await newPhone(browser, server);
  await onboard(first, "/test/");
  await first.getByRole("button", { name: "Settings" }).click();
  await first.getByRole("button", { name: "Create an account or sign in" }).click();
  const axe = await new AxeBuilder({ page: first }).include('[role="dialog"]').analyze();
  expect(axe.violations).toEqual([]);

  const sheet = first.getByRole("dialog");
  await signIn(first);
  await first.getByLabel("Username").fill("taken");
  await first.getByRole("button", { name: "Continue" }).click();
  await expect(first.getByRole("alert")).toContainText("taken");
  await first.getByLabel("Username").fill("ann_lifts");
  await first.getByRole("button", { name: "Continue" }).click();
  await expect(sheet).toBeHidden();
  await expect(first.locator("#set-account")).toContainText("Backed up");

  // The server goes away: the workout still saves here, and goes up when it's back.
  server.down = true;
  await first.getByRole("button", { name: "Today" }).click();
  await workout(first);
  await first.getByRole("button", { name: "Settings" }).click();
  await expect(first.locator("#set-account")).toContainText("still saved on this phone");
  await first.reload();
  await first.getByRole("button", { name: "Progress" }).click();
  await expect(first.locator(".stat").filter({ hasText: "sessions" }).locator("b")).toHaveText("1");
  server.down = false;
  await first.getByRole("button", { name: "Settings" }).click();
  await first.getByRole("button", { name: "Back up to account" }).click();
  await expect.poll(() => server.copy?.sessions.length).toBe(1);
  await first.context().close();

  // Reinstalled: nothing on the phone.
  const again = await newPhone(browser, server);
  await again.getByRole("button", { name: "I have an account" }).click();
  await signIn(again);
  await expect(again.getByRole("navigation", { name: "Sections" })).toBeVisible();
  await again.getByRole("button", { name: "Progress" }).click();
  await expect(again.locator(".stat").filter({ hasText: "sessions" }).locator("b")).toHaveText("1");
  await again.getByRole("button", { name: "Settings" }).click();
  await expect(again.locator("#set-account")).toContainText("ann_lifts");

  // Resetting the phone signs out and leaves the account's copy.
  await again.getByRole("button", { name: "Reset all data" }).click();
  await again.getByRole("button", { name: "Delete everything" }).click();
  await expect(again.getByRole("button", { name: "I have an account" })).toBeVisible();
  expect(server.copy?.sessions).toHaveLength(1);
  await again.context().close();
});

test("answers to the health questions stay on the phone, and are asked again after a reinstall", async ({ browser }) => {
  const server = new Server();
  const page = await newPhone(browser, server);
  await setUpAt70(page, "/test/");
  const q = page.getByRole("region", { name: "Three questions before you start" });
  await expect(q).toContainText("not in your account");
  for (const name of ["Health condition", "Symptoms", "Doctor's limits"]) {
    await q.getByRole("group", { name }).getByRole("button", { name: "Yes" }).click();
  }
  await q.getByRole("button", { name: "Save my answers" }).click();
  await expect(page.getByRole("heading", { name: "Check with your doctor first" })).toBeVisible();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Create an account or sign in" }).click();
  await signIn(page);
  await page.getByLabel("Username").fill("ann_lifts");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#set-account")).toContainText("Backed up");
  expect(server.copy?.core).toHaveProperty("profile");
  expect(server.copy?.core).not.toHaveProperty("health");
  await page.context().close();

  const again = await newPhone(browser, server);
  await again.getByRole("button", { name: "I have an account" }).click();
  await signIn(again);
  await expect(again.getByRole("region", { name: "Three questions before you start" })).toBeVisible();
  await again.context().close();
});

test("a wrong code is explained, and deleting the account keeps the phone's workouts", async ({ browser }) => {
  const server = new Server();
  const page = await newPhone(browser, server);
  await onboard(page, "/test/");
  await workout(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Create an account or sign in" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Email", { exact: true }).fill("ann@example.com");
  await sheet.getByRole("switch", { name: "Store my data in my account" }).check();
  await sheet.getByRole("button", { name: "Email me a code" }).click();
  await sheet.getByLabel("Code").fill("999999");
  await sheet.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(sheet.getByRole("alert")).toContainText("That code didn't work");
  await sheet.getByLabel("Code").fill("123456");
  await sheet.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Username").fill("ann_lifts");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(sheet).toBeHidden();

  const card = page.locator("#set-account");
  await card.getByRole("button", { name: "Delete account" }).click();
  await card.getByRole("button", { name: "Delete account" }).click();
  await expect(card).toContainText("Your account was deleted");
  expect(server.deleted).toBe(true);
  await page.getByRole("button", { name: "Progress" }).click();
  await expect(page.locator(".stat").filter({ hasText: "sessions" }).locator("b")).toHaveText("1");
  await page.context().close();
});

test("different workouts here and in the account: the person picks, over any tab", async ({ browser }) => {
  const server = new Server();
  const a = await newPhone(browser, server);
  await onboard(a, "/test/");
  await workout(a);
  await a.getByRole("button", { name: "Settings" }).click();
  await a.getByRole("button", { name: "Create an account or sign in" }).click();
  await signIn(a);
  await expect.poll(() => server.copy?.sessions.length).toBe(1);
  await a.context().close();

  const b = await newPhone(browser, server);
  await onboard(b, "/test/");
  await workout(b);
  await b.getByRole("button", { name: "Settings" }).click();
  await b.getByRole("button", { name: "Create an account or sign in" }).click();
  await signIn(b);
  await b.getByLabel("Username").fill("ann_lifts");
  await b.getByRole("button", { name: "Continue" }).click();
  const ask = b.getByRole("alert").filter({ hasText: "Which workouts do you want to keep?" });
  await expect(ask).toContainText("Your account has 1 workout and this phone has 1 workout");
  await ask.getByRole("button", { name: "Use my account's" }).click();
  await expect(ask).toBeHidden();
  await expect(b.getByRole("button", { name: "Undo restore" })).toBeVisible();
  await b.context().close();
});

test("the real app shows no accounts yet", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Your data" })).toBeVisible();
  await expect(page.locator("#set-account")).toHaveCount(0);
});

const gateSignIn = async (page: Page, email = "ann@example.com", code = "123456") => {
  await expect(page.getByRole("heading", { name: "Create an account or sign in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Set up my plan" })).toHaveCount(0);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("switch", { name: "Store my data in my account" }).check();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code").fill(code);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
};

test("with accounts required: sign up comes first, and the app opens with the server down", async ({ browser }) => {
  const server = new Server();
  const page = await newPhone(browser, server, true);
  await page.goto("/test/");
  await expect(page.getByRole("button", { name: "Not now" })).toHaveCount(0);
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(axe.violations).toEqual([]);
  await gateSignIn(page);
  await page.getByLabel("Username").fill("ann_lifts");
  await page.getByRole("button", { name: "Continue" }).click();
  // The button keeps the full width with the signed-in line below it.
  await expect(page.getByText("Signed in as ann@example.com")).toBeVisible();
  const main = (await page.getByRole("main").boundingBox())!;
  expect((await page.getByRole("button", { name: "Set up my plan" }).boundingBox())!.width).toBeGreaterThan(main.width * 0.85);
  await onboard(page, "/test/");
  await expect.poll(() => server.copy?.rev ?? 0).toBeGreaterThan(0);

  // Signed in already, no server: straight into the app, and a workout saves.
  server.down = true;
  await page.reload();
  await workout(page);
  await page.reload();
  await page.getByRole("button", { name: "Progress" }).click();
  await expect(page.locator(".stat").filter({ hasText: "sessions" }).locator("b")).toHaveText("1");

  // Signing out closes the app, with a way to keep or delete what's on the phone.
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("1 workout still here")).toBeVisible();
  await page.getByRole("button", { name: "Delete from this phone" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByText("still here")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Create an account or sign in" })).toBeVisible();
  await page.context().close();
});

test("the reviewer's account signs in with its fixed code", async ({ browser }) => {
  const server = new Server();
  server.username = "reviewer";
  const page = await newPhone(browser, server, true);
  await page.goto("/test/");
  await gateSignIn(page, "review@example.com", "11111111");
  await expect(page.getByRole("alert")).toContainText("That code didn't work");
  await page.getByLabel("Code").fill("24681357");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Set up my plan" })).toBeVisible();
  await page.context().close();
});
