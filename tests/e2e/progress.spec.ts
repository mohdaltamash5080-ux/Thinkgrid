import AxeBuilder from "@axe-core/playwright";
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import type { GameId } from "../../src/config/games";
import { dealtRound, perfectPlay } from "../support/perfect-play";
import { addScore, existingPlayer, PASSWORD, randomIp, signIn, sql } from "../support/players";

test.use({ extraHTTPHeaders: async ({}, provide) => provide({ "x-forwarded-for": randomIp() }) });

async function signedIn(page: Page, request: APIRequestContext, name = "Asha") {
  const player = await existingPlayer(request, name);
  await signIn(page, player.email);
  await expect(page).toHaveURL("/dashboard");
  return player;
}

const visible = (page: Page, region: string) => page.getByRole("region", { name: region }).filter({ visible: true });

test("the daily challenge: one try, extra XP, achievements and a place in the ranking", async ({ page, request, isMobile }) => {
  test.skip(isMobile, "Played once; layout is checked separately.");
  test.slow();
  const player = await signedIn(page, request);
  await page.getByRole("link", { name: "Open the daily challenge" }).click();
  await expect(page.getByRole("heading", { name: "Daily challenge" })).toBeVisible();
  await page.getByRole("button", { name: "Use my try" }).click();

  await expect(async () => {
    expect(await sql(request, "select id from game_sessions where user_id = $1", [player.id])).toHaveLength(1);
  }).toPass();
  const [session] = await sql<{ game_id: GameId; mode: string }>(request, "select game_id, mode from game_sessions where user_id = $1", [player.id]);
  expect(session!.mode).toBe("challenge");
  await perfectPlay[session!.game_id](page, await dealtRound(request, player.id, session!.game_id));

  await expect(page.getByTestId("score")).toBeVisible({ timeout: 15_000 });
  const score = (await page.getByTestId("score").textContent())!;
  const unlocked = page.getByRole("region", { name: "achievements unlocked" });
  for (const name of ["First move.", "Flawless.", "On the day."]) await expect(unlocked).toContainText(name);
  // The ranking under the result catches up without a reload.
  await expect(page.getByRole("row", { name: /Asha \(you\)/ })).toContainText(score);

  const [saved] = await sql<{ xp: number; awarded: number }>(request,
    "select p.xp::int as xp, s.xp_awarded as awarded from player_progress p join game_scores s using (user_id) where user_id = $1", [player.id]);
  // How many unlock depends on the day's game, so compare with what was recorded.
  const [earned] = await sql<{ count: number; xp: number }>(request,
    "select count(*)::int as count, sum(xp_reward)::int as xp from user_achievements join achievements on id = achievement_id where user_id = $1", [player.id]);
  expect(earned!.count).toBeGreaterThanOrEqual(3);
  expect(saved!.xp).toBe(saved!.awarded + earned!.xp);

  await page.goto("/challenges/daily");
  await expect(page.getByRole("heading", { name: `You scored ${score}` })).toBeVisible();
  await expect(page.getByRole("button", { name: "Use my try" })).toHaveCount(0);
  await page.goto("/profile");
  await expect(page.getByText(`${earned!.count} of 14 unlocked`)).toBeVisible();
});

test("giving up a challenge uses the try, on the page and in the API", async ({ page, request }) => {
  const player = await signedIn(page, request);
  await page.goto("/challenges/weekly");
  await page.getByRole("button", { name: "Use my try" }).click();
  await page.getByRole("button", { name: "Give up this try" }).click();
  await expect(page.getByRole("heading", { name: "Your try is used" })).toBeVisible();

  const [attempt] = await sql<{ challenge_id: string }>(request, "select challenge_id from challenge_attempts where user_id = $1", [player.id]);
  const again = await page.request.post("/api/rounds", { data: { challengeId: attempt!.challenge_id } });
  expect(again.status()).toBe(409);
  expect(await again.json()).toMatchObject({ error: { code: "already_played" } });
});

test("guests can read a challenge and its ranking but not play it", async ({ page }) => {
  await page.goto("/challenges/daily");
  await expect(page.getByRole("link", { name: "Sign in to play" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Today's ranking" })).toBeVisible();
  expect((await page.goto("/challenges/hourly"))?.status()).toBe(404);
});

test("leaderboards rank by best round, by week and by game, and always show you", async ({ page, request }) => {
  const you = await signedIn(page, request, "Asha");
  const rival = await existingPlayer(request, "Rival");
  const hidden = await existingPlayer(request, "Hidden player");
  await sql(request, "update profiles set is_public = false where id = $1", [hidden.id]);
  await addScore(request, you.id, "sudoku", 610);
  await addScore(request, you.id, "sudoku", 300);
  await addScore(request, rival.id, "sudoku", 990, 40);
  await addScore(request, rival.id, "sudoku", 600);
  await addScore(request, hidden.id, "sudoku", 999);

  const order = async () => {
    const rows = await page.getByRole("row").allTextContents();
    return [rows.findIndex((r) => r.includes("Asha (you)")), rows.findIndex((r) => r.includes(rivalName))];
  };
  const [{ username: rivalName }] = (await sql<{ username: string }>(request, "select username from profiles where id = $1", [rival.id])) as [{ username: string }];

  await page.goto("/leaderboard?game=sudoku&period=week");
  await expect(page.getByRole("row", { name: /Asha \(you\)/ })).toContainText("610");
  const picture = (await page.locator("tbody [data-avatar]").first().boundingBox())!;
  expect([picture.width, picture.height]).toEqual([36, 36]);
  let [yours, theirs] = await order();
  expect(yours).toBeLessThan(theirs!);
  await expect(page.getByText("Hidden player")).toHaveCount(0);

  await page.getByRole("link", { name: "All time" }).click();
  await expect(page).toHaveURL(/period=all/);
  await expect(page.getByRole("row", { name: new RegExp(rivalName) })).toContainText("990");
  [yours, theirs] = await order();
  expect(yours).toBeGreaterThan(theirs!);
});

test("analytics draws the player's results, with the same numbers in a table", async ({ page, request }) => {
  const player = await signedIn(page, request);
  await page.goto("/analytics");
  await expect(visible(page, "Rounds played")).toContainText("No rounds in this range");

  await addScore(request, player.id, "reaction-speed", 200, 3, 310);
  await addScore(request, player.id, "reaction-speed", 250, 0, 275);
  await addScore(request, player.id, "pattern-iq", 420, 1);
  await addScore(request, player.id, "memory-matrix", 380, 200);
  await page.reload();

  const reaction = visible(page, "Reaction time");
  await expect(reaction.locator(".recharts-line-dot")).toHaveCount(2);
  await reaction.getByText("Show as a table").click();
  await expect(reaction.getByRole("table")).toContainText("275 ms");
  await expect(visible(page, "Logic").getByRole("listitem")).toHaveCount(3);
  await expect(visible(page, "Memory")).toContainText("Play Memory Matrix");

  await page.getByRole("link", { name: "Last 12 months" }).click();
  await expect(visible(page, "Memory").locator(".recharts-line-dot")).toHaveCount(1);
});

test("profile edits are checked, saved and shown", async ({ page, request }) => {
  const player = await signedIn(page, request);
  const taken = await existingPlayer(request);
  const [{ username }] = (await sql<{ username: string }>(request, "select username from profiles where id = $1", [taken.id])) as [{ username: string }];
  const mine = `asha_${player.id.slice(0, 8)}`;

  await page.goto("/settings");
  await expect(page.getByText(`Signed in as ${player.email}`)).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Asha Rao");
  await page.getByLabel("Username").fill(username.toUpperCase());
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Someone already has that username.")).toBeVisible();
  await expect(page.getByLabel("Username")).toBeFocused();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Asha Rao");

  await page.getByLabel("Username").fill(mine);
  await page.getByRole("radio", { name: "Pattern 5" }).check({ force: true });
  await page.getByLabel("Show me on leaderboards").uncheck();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();

  expect(await sql(request, "select display_name, username, avatar_key, is_public from profiles where id = $1", [player.id])).toEqual([
    { display_name: "Asha Rao", username: mine, avatar_key: "tile-5", is_public: false },
  ]);
  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Asha Rao" })).toBeVisible();
});

test("game history pages back without repeating or losing a round", async ({ page, request }) => {
  const player = await signedIn(page, request);
  for (let i = 0; i < 17; i++) await addScore(request, player.id, "stroop", 101 + i, i / 24);
  await page.goto("/profile");
  const rows = visible(page, "Game history").getByRole("row");
  await expect(rows).toHaveCount(16);
  await page.getByRole("link", { name: "Earlier rounds" }).click();
  const earlier = visible(page, "Earlier rounds").getByRole("row");
  await expect(earlier).toHaveCount(3);
  await expect(earlier.nth(1)).toContainText("116");
  await expect(earlier.nth(2)).toContainText("117");
});

test("deleting an account needs the username typed, then removes everything", async ({ page, request }) => {
  const player = await signedIn(page, request);
  await addScore(request, player.id, "stroop", 100);
  const [{ username }] = (await sql<{ username: string }>(request, "select username from profiles where id = $1", [player.id])) as [{ username: string }];
  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete account" }).click();
  const confirm = page.getByRole("button", { name: "Delete account for good" });
  await expect(confirm).toBeDisabled();
  await page.getByLabel(`Type ${username} to confirm`).fill(username);
  await confirm.click();
  await expect(page).toHaveURL("/");
  for (const table of ["profiles where id", "game_scores where user_id", "player_progress where user_id"]) {
    expect(await sql(request, `select 1 from ${table} = $1`, [player.id])).toEqual([]);
  }
  await signIn(page, player.email, PASSWORD);
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
});

test("signing out everywhere ends the session on other devices", async ({ page, browser, request }) => {
  const player = await signedIn(page, request);
  const other = await browser.newContext();
  const phone = await other.newPage();
  await signIn(phone, player.email);
  await expect(phone).toHaveURL("/dashboard");
  await phone.goto("/settings");
  await phone.getByRole("button", { name: "Sign out on every device" }).click();
  await expect(phone).toHaveURL("/sign-in");
  // Refresh tokens are gone, so the first device cannot renew.
  const cookie = (await page.context().cookies()).find((c) => c.name.endsWith("-auth-token"))!;
  const session = JSON.parse(Buffer.from(cookie.value.replace("base64-", ""), "base64url").toString());
  const expired = Buffer.from(JSON.stringify({ ...session, expires_at: 1 })).toString("base64url");
  await page.context().addCookies([{ ...cookie, value: `base64-${expired}` }]);
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/sign-in");
  await other.close();
});

for (const theme of ["dark", "light"] as const) {
  test(`progress pages fit and have no detectable accessibility problems (${theme})`, async ({ page, request }) => {
    test.slow();
    await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
    const player = await signedIn(page, request, "Asha With A Rather Long Name Indeed Yes");
    const games: GameId[] = ["reaction-speed", "stroop", "memory-matrix", "dual-n-back", "pattern-iq", "sudoku", "logic-detective"];
    for (const [i, game] of games.entries()) {
      await addScore(request, player.id, game, 400 + i * 30, 4, 300);
      await addScore(request, player.id, game, 430 + i * 30, 1, 280);
    }
    for (const path of ["/dashboard", "/challenges/daily", "/leaderboard?period=all", "/analytics", "/profile", "/settings"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      if (path === "/analytics") await expect(page.locator(".recharts-surface").first()).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(page.viewportSize()!.width);
    }
  });
}
