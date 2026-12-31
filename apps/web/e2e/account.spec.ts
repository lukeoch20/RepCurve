import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { onboard, setUpAt70, openSettings, logSet } from "./helpers";

/** A pretend account server, kept outside the browser so it outlives a "deleted" app. */
const URL_ = "https://accounts.example.test";
class Server {
  copy: { rev: number; core: unknown; sessions: { id: string }[] } | null = null;
  username: string | null = null;
  down = false;
  deleted = false;
  unlinked: string | null = null;
  /** More of the app's account settings, e.g. to offer Apple and Google (cloudConfig.ts). */
  config: Record<string, unknown> = {};
  async attach(context: BrowserContext, required: boolean) {
    await context.addInitScript(({ url, required, config }) => {
      localStorage.setItem("repcurve-test.cloudConfig", JSON.stringify({ url, required, key: "sb_publishable_test", demo: "review@example.com", ...config }));
      for (const k of ["repcurve-test.tips"]) localStorage.setItem(k, JSON.stringify({ off: true, seen: [] }));
      localStorage.setItem("repcurve-test.pats", "off");
    }, { url: URL_, required, config: this.config });
    await context.route(`${URL_}/**`, async (route) => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      const req = route.request();
      if (this.down) return route.abort();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers });
      const path = new URL(req.url()).pathname;
      const body = (req.postDataJSON() ?? {}) as { token: string; provider?: string; id_token?: string; code?: string; password?: string; email: string; p_username: string; p_expected: number; p_core: unknown; p_sessions: { id: string }[]; p_replace: boolean };
      const json = (v: unknown, status = 200) => route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(v) });
      const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
      if (path === "/auth/v1/otp") return json({});
      if (path === "/auth/v1/verify" || path === "/auth/v1/token") {
        if (body.provider && body.id_token !== `pretend-${body.provider}`) return json({ code: 400, error_code: "validation_failed", msg: "Bad ID token" }, 400);
        if (path.endsWith("token") && !body.provider && body.password !== "24681357") return json({ code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
        if (path.endsWith("verify") && body.token !== "123456") return json({ code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" }, 403);
        const exp = Math.floor(Date.now() / 1000) + 3600;
        return json({ access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: "u1", exp })}.c2ln`, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: "u1", email: body.email ?? "x1@privaterelay.appleid.com", aud: "authenticated", app_metadata: { providers: [body.provider ?? "email"] }, user_metadata: {}, created_at: "2026-12-29T00:00:00Z" } });
      }
      if (path === "/auth/v1/logout") return route.fulfill({ status: 204, headers });
      if (path === "/functions/v1/unlink-apple") {
        this.unlinked = body.code ?? null;
        return json({ unlinked: true });
      }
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
  await sheet.getByLabel("Email address", { exact: true }).fill("Ann@Example.com ");
  await sheet.getByRole("button", { name: "Email me a code" }).click();
  await expect(sheet.getByText("ann@example.com")).toBeVisible();
  await sheet.getByLabel("Code").fill("123456");
  await sheet.getByRole("button", { name: "Sign in", exact: true }).click();
}
/** Someone new: a username, and their yes to storing the data. */
async function pickName(page: Page) {
  await page.getByRole("textbox", { name: "Username" }).fill("ann_lifts");
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await page.getByRole("switch", { name: "Store my data in my account" }).check();
  await page.getByRole("button", { name: "Continue" }).click();
}
async function workout(page: Page) {
  await page.getByRole("button", { name: "Start workout" }).click();
  await logSet(page);
  await logSet(page);
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await page.getByRole("button", { name: "Back to Today" }).click();
}

test("create an account, delete the app, sign in with the same email: the workouts are back", async ({ browser }) => {
  const server = new Server();
  const first = await newPhone(browser, server);
  await onboard(first, "/test/");
  await openSettings(first, "Account");
  await first.getByRole("button", { name: "Create an account or sign in" }).click();
  const axe = await new AxeBuilder({ page: first }).include('[role="dialog"]').analyze();
  expect(axe.violations).toEqual([]);

  const sheet = first.getByRole("dialog");
  await signIn(first);
  await first.getByRole("switch", { name: "Store my data in my account" }).check();
  await first.getByRole("textbox", { name: "Username" }).fill("taken");
  await first.getByRole("button", { name: "Continue" }).click();
  await expect(first.getByRole("alert")).toContainText("taken");
  await first.getByRole("textbox", { name: "Username" }).fill("ann_lifts");
  await first.getByRole("button", { name: "Continue" }).click();
  await expect(sheet).toBeHidden();
  await expect(first.locator("#set-account")).toContainText("Backed up");

  // The server goes away: the workout still saves here, and goes up when it's back.
  server.down = true;
  await first.getByRole("button", { name: "Today", exact: true }).click();
  await workout(first);
  await openSettings(first, "Account");
  await expect(first.locator("#set-account")).toContainText("still saved on this phone");
  await first.reload();
  await first.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(first.locator(".stat").filter({ hasText: "sessions" }).locator("b")).toHaveText("1");
  server.down = false;
  await openSettings(first, "Account");
  await first.getByRole("button", { name: "Back up to account" }).click();
  await expect.poll(() => server.copy?.sessions.length).toBe(1);
  await first.context().close();

  // Reinstalled: nothing on the phone.
  const again = await newPhone(browser, server);
  await again.getByRole("button", { name: "I have an account" }).click();
  await signIn(again);
  await expect(again.getByRole("navigation", { name: "Sections" })).toBeVisible();
  await again.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(again.locator(".stat").filter({ hasText: "sessions" }).locator("b")).toHaveText("1");
  await openSettings(again, "Account");
  await expect(again.locator("#set-account")).toContainText("ann_lifts");

  // Resetting the phone signs out and leaves the account's copy.
  await openSettings(again, "Data & diagnostics");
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
  await openSettings(page, "Account");
  await page.getByRole("button", { name: "Create an account or sign in" }).click();
  await signIn(page);
  await pickName(page);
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
  await openSettings(page, "Account");
  await page.getByRole("button", { name: "Create an account or sign in" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Email address", { exact: true }).fill("ann@example.com");
  await sheet.getByRole("button", { name: "Email me a code" }).click();
  await sheet.getByLabel("Code").fill("999999");
  await sheet.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(sheet.getByRole("alert")).toContainText("That code didn't work");
  await sheet.getByLabel("Code").fill("123456");
  await sheet.getByRole("button", { name: "Sign in", exact: true }).click();
  await pickName(page);
  await expect(sheet).toBeHidden();

  const card = page.locator("#set-account");
  await card.getByRole("button", { name: "Delete account" }).click();
  await card.getByRole("button", { name: "Delete account" }).click();
  await expect(card).toContainText("Your account was deleted");
  expect(server.deleted).toBe(true);
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.locator(".stat").filter({ hasText: "sessions" }).locator("b")).toHaveText("1");
  await page.context().close();
});

test("different workouts here and in the account: the person picks, over any tab", async ({ browser }) => {
  const server = new Server();
  const a = await newPhone(browser, server);
  await onboard(a, "/test/");
  await workout(a);
  await openSettings(a, "Account");
  await a.getByRole("button", { name: "Create an account or sign in" }).click();
  await signIn(a);
  // Nothing goes up before they've agreed to it.
  await expect(a.getByRole("heading", { name: "Pick a username" })).toBeVisible();
  expect(server.copy).toBeNull();
  await pickName(a);
  await expect.poll(() => server.copy?.sessions.length).toBe(1);
  await a.context().close();

  const b = await newPhone(browser, server);
  await onboard(b, "/test/");
  await workout(b);
  await openSettings(b, "Account");
  await b.getByRole("button", { name: "Create an account or sign in" }).click();
  await signIn(b);
  await b.getByRole("button", { name: "Done" }).click();
  const ask = b.getByRole("alert").filter({ hasText: "Which workouts do you want to keep?" });
  await expect(ask).toContainText("Your account has 1 workout and this phone has 1 workout");
  await ask.getByRole("button", { name: "Use my account's" }).click();
  await expect(ask).toBeHidden();
  await openSettings(b, "Data & diagnostics");
  await expect(b.getByRole("button", { name: "Undo restore" })).toBeVisible();
  await b.context().close();
});

test("the real app shows no accounts yet", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Data & diagnostics/ })).toBeVisible();
  await expect(page.locator("#set-account")).toHaveCount(0);
});

const gateSignIn = async (page: Page, email = "ann@example.com", code = "123456") => {
  await expect(page.getByRole("heading", { name: "Sign in or join" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Set up my plan" })).toHaveCount(0);
  await page.getByLabel("Email address", { exact: true }).fill(email);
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
  await pickName(page);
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
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.locator(".stat").filter({ hasText: "sessions" }).locator("b")).toHaveText("1");

  // Signing out closes the app, with a way to keep or delete what's on the phone.
  await openSettings(page, "Account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("1 workout still here")).toBeVisible();
  await page.getByRole("button", { name: "Delete from this phone" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByText("still here")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Sign in or join" })).toBeVisible();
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

const SOCIAL = { apple: true, google: "1-a.apps.googleusercontent.com", pretend: "ok" };

test("the opening page: Apple, Google or email, with a way back when it was the wrong one", async ({ browser }) => {
  const server = new Server();
  server.config = SOCIAL;
  const page = await newPhone(browser, server, true);
  await page.goto("/test/");
  const buttons = page.getByRole("button", { name: /^Continue with/ });
  await expect(buttons).toHaveText([/Apple/, /Google/, /email/]);
  // All on screen without scrolling, as Apple asks.
  for (const b of await buttons.all()) await expect(b).toBeInViewport({ ratio: 1 });
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);

  await buttons.nth(2).click();
  await expect(page.getByRole("heading", { name: "Your email" })).toBeVisible();
  await page.getByRole("button", { name: "Other ways to sign in" }).click();
  await buttons.nth(1).click();
  await expect(page.getByRole("heading", { name: "Pick a username" })).toBeVisible();
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Sign in another way" }).click();
  await buttons.nth(0).click();
  await expect(page.getByText("new account with x1@privaterelay.appleid.com")).toBeVisible();
  await pickName(page);
  await onboard(page, "/test/");
  await expect.poll(() => server.copy?.rev ?? 0).toBeGreaterThan(0);

  await openSettings(page, "Account");
  const card = page.locator("#set-account");
  await expect(card).toContainText("Using Sign in with Apple");
  await card.getByRole("button", { name: "Delete account" }).click();
  await card.getByRole("button", { name: "Delete account" }).click();
  await expect(buttons.first()).toBeVisible();
  expect(server.deleted).toBe(true);
  expect(server.unlinked).toBe("pretend-code");
  await expect(page.getByText("Your RepCurve account is deleted")).toHaveCount(0);
  await page.context().close();
});

test("closing Apple's or Google's sign-in changes nothing and isn't an error", async ({ browser }) => {
  const server = new Server();
  server.config = { ...SOCIAL, pretend: "cancelled" };
  const page = await newPhone(browser, server, true);
  await page.goto("/test/");
  const google = page.getByRole("button", { name: "Continue with Google" });
  await google.click();
  await expect(google).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Sign in or join" })).toBeVisible();
  await page.context().close();
});
