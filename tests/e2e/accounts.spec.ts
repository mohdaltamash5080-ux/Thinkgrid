import AxeBuilder from "@axe-core/playwright";
import { type APIRequestContext, type BrowserContext, expect, type Page, test } from "@playwright/test";
import { existingPlayer, PASSWORD, randomIp, signIn, sql, SUPABASE } from "../support/players";

test.use({ extraHTTPHeaders: async ({}, provide) => provide({ "x-forwarded-for": randomIp() }) });

const newEmail = () => `player-${crypto.randomUUID()}@example.com`;

async function mailTo(request: APIRequestContext, email: string) {
  return (await (await request.get(`${SUPABASE}/test/mail?to=${email}`)).json()) as { type: string; link: string; anyDeviceLink: string }[];
}

const greeting = (page: Page, name = "Asha") => expect(page.getByRole("heading", { name: `Hello, ${name}` })).toBeVisible();

test("sign up, confirm by email, land on the dashboard, sign out", async ({ page, request }) => {
  const email = newEmail();
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Asha");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("New password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText(email);

  await signIn(page, email);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Confirm your email first");

  await page.goto((await mailTo(request, email))[0]!.link);
  await expect(page).toHaveURL("/dashboard");
  await greeting(page);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/sign-in");
});

test("a used confirmation link explains itself", async ({ page, request }) => {
  const email = newEmail();
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Asha");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("New password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toBeVisible();
  const { link } = (await mailTo(request, email))[0]!;
  await page.goto(link);
  await greeting(page);
  await page.context().clearCookies();
  await page.goto(link);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("already used");
});

test("signing up with a taken email gives nothing away and sends nothing", async ({ page, request }) => {
  const { email } = await existingPlayer(request);
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Someone else");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("New password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText(`Open the link we sent to ${email}`);
  expect(await mailTo(request, email)).toEqual([]);
});

test("form mistakes are explained, and typed values survive", async ({ page }) => {
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Asha");
  await page.getByLabel("Email").fill("not-an-email");
  await page.getByLabel("New password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Use at least 10 characters.")).toBeVisible();
  await expect(page.getByLabel("Email")).toBeFocused();
  await expect(page.getByLabel("Name")).toHaveValue("Asha");
});

test("a wrong password and an unknown email get the same answer", async ({ page, request }) => {
  const { email } = await existingPlayer(request);
  for (const address of [email, newEmail()]) {
    await signIn(page, address, "wrong password");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("That email and password don't match an account.");
  }
});

test("password reset works on another device and signs out the old one", async ({ page, browser, request }) => {
  const { email } = await existingPlayer(request);
  await signIn(page, email);
  await greeting(page);

  const other = await browser.newContext();
  const phone = await other.newPage();
  await phone.goto("/forgot-password");
  await phone.getByLabel("Email").fill(email);
  await phone.getByRole("button", { name: "Send link" }).click();
  await expect(phone.getByRole("status")).toContainText(email);

  // Opened somewhere that never asked for it.
  await phone.context().clearCookies();
  await phone.goto((await mailTo(request, email))[0]!.anyDeviceLink);
  await expect(phone).toHaveURL("/reset-password");
  await phone.getByLabel("New password").fill(PASSWORD);
  await phone.getByRole("button", { name: "Save password" }).click();
  await expect(phone.getByRole("main").getByRole("alert")).toContainText("current password");
  await phone.getByLabel("New password").fill("a brand new password");
  await phone.getByRole("button", { name: "Save password" }).click();
  await expect(phone).toHaveURL("/dashboard");

  await phone.getByRole("button", { name: "Sign out" }).click();
  await expect(phone).toHaveURL("/");
  await signIn(phone, email);
  await expect(phone.getByRole("main").getByRole("alert")).toBeVisible();
  await signIn(phone, email, "a brand new password");
  await greeting(phone);
  await other.close();
});

test("Google sign-in creates a player with their Google name", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await greeting(page, "Gita Google");
});

test("the callback never leaves this site", async ({ page, request }) => {
  const email = newEmail();
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Asha");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("New password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toBeVisible();
  const { anyDeviceLink } = (await mailTo(request, email))[0]!;
  await page.goto(`${anyDeviceLink}&next=${encodeURIComponent("//evil.example/x")}`);
  await expect(page).toHaveURL("/dashboard");
});

test("repeated sign-in attempts are stopped", async ({ page }) => {
  await page.goto("/sign-in");
  const alert = page.getByRole("main").getByRole("alert");
  for (let i = 0; i < 21; i++) {
    await page.getByLabel("Email").fill("nobody@example.com");
    await page.getByLabel("Password", { exact: true }).fill("wrong password");
    await Promise.all([
      page.waitForResponse((r) => r.request().method() === "POST"),
      page.getByRole("button", { name: "Sign in" }).click(),
    ]);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  }
  await expect(alert).toContainText("Too many attempts");
});

test("a new player sees honest empty states", async ({ page, request }) => {
  const { email } = await existingPlayer(request);
  await signIn(page, email);
  await greeting(page);
  await expect(page.getByText("Level 1", { exact: true })).toBeVisible();
  await expect(page.getByText("No streak right now.")).toBeVisible();
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Challenges" })).toContainText("One try");
});

async function giveHistory(request: APIRequestContext, id: string, game: string, score: number, hoursAgo: number) {
  const session = crypto.randomUUID();
  const at = new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
  await sql(request, `insert into game_sessions (id, user_id, game_id, difficulty, seed, started_at, expires_at)
    values ($1, $2, $3, 1, 1, $4::timestamptz, $4::timestamptz + interval '10 minutes')`, [session, id, game, at]);
  await sql(request, `insert into game_scores (session_id, user_id, game_id, score, rating_points, accuracy, duration_ms, input_log, created_at)
    values ($1, $2, $3, $4, 100, 0.8, 90000, '[]', $5)`, [session, id, game, score, at]);
}

test("the dashboard shows this player's rows and nobody else's", async ({ page, request }) => {
  const { email, id } = await existingPlayer(request);
  const stranger = await existingPlayer(request, "Stranger");
  await giveHistory(request, id, "memory-matrix", 1234, 0);
  await giveHistory(request, id, "pattern-iq", 567, 24);
  await giveHistory(request, stranger.id, "memory-matrix", 9999, 0);
  await sql(request, "update player_progress set xp = 320, current_streak = 2, longest_streak = 6, last_played_on = (now() at time zone 'utc')::date where user_id = $1", [id]);

  await signIn(page, email);
  await greeting(page);
  await expect(page.getByText("Level 3", { exact: true })).toBeVisible();
  await expect(page.getByText("130 XP to level 4")).toBeVisible();
  await expect(page.getByText("2-day streak. Your longest is 6 days.")).toBeVisible();
  const rounds = page.getByRole("region", { name: "Recent rounds" });
  await expect(rounds.getByRole("listitem")).toHaveCount(2);
  await expect(rounds).toContainText("1,234");
  await expect(rounds).not.toContainText("9,999");
  await expect(page.getByRole("region", { name: "Your week" })).toContainText("80%");
});

interface StoredSession {
  access_token: string;
  refresh_token: string;
  expires_at: number;
}

async function readSession(context: BrowserContext) {
  const cookie = (await context.cookies()).find((c) => c.name.endsWith("-auth-token"))!;
  const session = JSON.parse(Buffer.from(cookie.value.replace("base64-", ""), "base64url").toString()) as StoredSession;
  const save = (value: StoredSession) =>
    context.addCookies([{ ...cookie, value: `base64-${Buffer.from(JSON.stringify(value)).toString("base64url")}` }]);
  return { session, save };
}

test("an expired session is renewed once, and the new one is kept", async ({ page, request, context }) => {
  const { email } = await existingPlayer(request);
  await signIn(page, email);
  await greeting(page);

  const before = await readSession(context);
  await before.save({ ...before.session, expires_at: Math.floor(Date.now() / 1000) - 60 });
  await page.goto("/dashboard");
  await greeting(page);
  const renewed = (await readSession(context)).session.refresh_token;
  expect(renewed).not.toBe(before.session.refresh_token);

  await page.reload();
  await greeting(page);
  expect((await readSession(context)).session.refresh_token).toBe(renewed);
});

test("an edited session cookie is refused", async ({ page, request, context }) => {
  const { email } = await existingPlayer(request);
  await signIn(page, email);
  await greeting(page);
  const { session, save } = await readSession(context);
  const [head, payload, signature] = session.access_token.split(".") as [string, string, string];
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  const forged = Buffer.from(JSON.stringify({ ...claims, sub: crypto.randomUUID() })).toString("base64url");
  await save({ ...session, access_token: `${head}.${forged}.${signature}` });
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/sign-in");
});

for (const theme of ["dark", "light"] as const) {
  test(`account pages have no detectable accessibility problems (${theme})`, async ({ page, request }) => {
    await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
    const scan = async () => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
      const width = page.viewportSize()!.width;
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    for (const path of ["/sign-in?problem=link", "/sign-up", "/forgot-password"]) {
      await page.goto(path);
      await scan();
    }
    const { email } = await existingPlayer(request);
    await signIn(page, email);
    await page.getByRole("region", { name: "Challenges" }).waitFor();
    await scan();
  });
}
