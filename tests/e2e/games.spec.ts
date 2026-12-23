import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { games } from "../../src/config/games";
import type { PatternRound } from "../../src/games/pattern-iq/round";
import type { StroopRound } from "../../src/games/stroop/engine";
import { dealtRound, perfectPlay } from "../support/perfect-play";
import { existingPlayer, randomIp, signIn, sql } from "../support/players";

test.use({ extraHTTPHeaders: async ({}, provide) => provide({ "x-forwarded-for": randomIp() }) });

test.describe("every game, played and saved", () => {
  test.skip(({ isMobile }) => isMobile, "The same code runs at every size; layout is checked separately.");

  for (const { id, name } of games) {
    test(name, async ({ page, request }) => {
      test.slow();
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      const player = await existingPlayer(request);
      await signIn(page, player.email);
      await expect(page).toHaveURL("/dashboard");

      await page.goto(`/play/${id}`);
      await page.getByRole("button", { name: "Start level 1" }).click();
      await perfectPlay[id](page, await dealtRound(request, player.id, id));

      const score = page.getByTestId("score");
      await expect(score).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText("100%")).toBeVisible();
      await expect(page.getByText("Your first score.")).toBeVisible();
      const shown = Number(await score.textContent());
      expect(shown).toBeGreaterThan(100);

      const saved = await sql(request, "select score, accuracy::float from game_scores where user_id = $1", [player.id]);
      expect(saved).toEqual([{ score: shown, accuracy: 1 }]);

      await page.goto("/dashboard");
      await expect(page.getByRole("region", { name: "Recent rounds" }).filter({ visible: true })).toContainText(name);
      await expect(page.getByRole("region", { name: "Your week" }).filter({ visible: true })).toContainText("1-day streak.");
      await page.goto("/games");
      await expect(page.getByRole("listitem").filter({ hasText: name }).first()).toContainText(String(shown));
      expect(problems).toEqual([]);
    });
  }
});

test("a guest plays without an account and is told the score isn't kept", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => r.url().includes("/api/") && calls.push(r.url()));
  await page.goto("/play/pattern-iq");
  await page.getByRole("radio", { name: "3" }).check({ force: true });
  await page.getByRole("button", { name: "Start level 3" }).click();
  for (let i = 1; i <= 8; i++) {
    await expect(page.getByText(`Sequence ${i} of 8`)).toBeVisible();
    if (i % 2) await page.getByRole("button", { name: "Skip" }).click();
    else await page.getByRole("group", { name: "Answers" }).getByRole("button").first().click();
  }
  await expect(page.getByTestId("score")).toBeVisible();
  await expect(page.getByText("This score isn't saved.")).toBeVisible();
  await expect(page.getByRole("region", { name: "How each one worked" }).getByText("No answer")).toHaveCount(4);
  expect(calls).toEqual([]);
});

test("the clock ends a round by itself", async ({ page }) => {
  await page.clock.install();
  await page.goto("/play/pattern-iq");
  await page.getByRole("button", { name: "Start level 1" }).click();
  await expect(page.getByText("Sequence 1 of 8")).toBeVisible();
  await page.clock.runFor(151_000);
  await expect(page.getByTestId("score")).toHaveText("0");
});

test("reaction speed voids a press that comes too early", async ({ page }) => {
  await page.goto("/play/reaction-speed");
  await page.getByRole("button", { name: "Start level 1" }).click();
  await expect(page.locator('[data-phase="waiting"]')).toBeVisible();
  await page.getByRole("button", { name: "Press when the signal appears" }).click();
  await expect(page.getByText("Too early.")).toBeVisible();
});

test("sudoku marks clashes, takes notes and gives hints", async ({ page }) => {
  await page.goto("/play/sudoku");
  await page.getByRole("button", { name: "Start level 1" }).click();
  const cell = page.locator('[aria-current="true"]');
  const index = await cell.getAttribute("data-cell");
  const row = Math.floor(Number(index) / 9);
  const given = page.locator(`[aria-label^="Row ${row + 1},"][aria-label$="given"]`).first();
  const digit = (await given.getAttribute("aria-label"))!.match(/, (\d), given/)![1]!;

  await page.getByRole("group", { name: "Numbers" }).getByRole("button", { name: digit, exact: true }).click();
  await expect(cell).toHaveAccessibleName(/clashes/);
  await page.getByRole("button", { name: "Erase" }).click();
  await page.getByRole("button", { name: "Notes off" }).click();
  await page.getByRole("group", { name: "Numbers" }).getByRole("button").nth(1).click();
  await page.getByRole("group", { name: "Numbers" }).getByRole("button").nth(4).click();
  await expect(cell).toHaveAccessibleName(/notes 2 5/);
  await page.getByRole("button", { name: "Hint" }).click();
  await expect(page.getByText("1 from hints")).toBeVisible();
  await expect(page.locator(`[data-cell="${index}"]`)).toHaveAccessibleName(/, [1-9]$/);
});

test.describe("the rounds API", () => {
  test.skip(({ isMobile }) => isMobile, "No interface involved.");

  test("turns away guests, bad requests and cheating", async ({ page, request }) => {
    const send = (path: string, data: unknown) => page.request.post(path, { data });
    expect((await send("/api/rounds", { gameId: "stroop", level: 1 })).status()).toBe(401);

    const player = await existingPlayer(request);
    await signIn(page, player.email);
    await expect(page).toHaveURL("/dashboard");
    for (const bad of [{ gameId: "chess", level: 1 }, { gameId: "stroop", level: 9 }, { gameId: "stroop" }, "text"]) {
      expect((await send("/api/rounds", bad)).status()).toBe(400);
    }
    expect((await page.request.post("/api/rounds", { form: { gameId: "stroop", level: 1 } })).status()).toBe(400);

    // A flawless round sent the moment it was dealt.
    const started = (await (await send("/api/rounds", { gameId: "stroop", level: 8 })).json()) as { id: string; puzzle: StroopRound };
    expect(JSON.stringify(started)).not.toContain("seed");
    const instant = { moves: { answers: started.puzzle.trials.map((t) => t.ink), times: started.puzzle.trials.map(() => 400) } };
    expect((await send(`/api/rounds/${started.id}`, instant)).status()).toBe(422);
    expect((await send(`/api/rounds/${started.id}`, instant)).status()).toBe(409);

    // Another player's round.
    const stranger = await existingPlayer(request, "Stranger");
    const [theirs] = await sql<{ id: string }>(request, "select start_round($1, 'stroop', 1, 5, 1, 600) ->> 'id' as id", [stranger.id]);
    expect((await send(`/api/rounds/${theirs!.id}`, instant)).status()).toBe(409);
    expect((await send("/api/rounds/not-an-id", instant)).status()).toBe(400);

    expect(await sql(request, "select * from game_scores where user_id = $1", [player.id])).toEqual([]);
  });

  test("keeps the moves when the connection drops, and saves them once it is back", async ({ page, request }) => {
    const player = await existingPlayer(request);
    await signIn(page, player.email);
    await expect(page).toHaveURL("/dashboard");
    await page.goto("/play/pattern-iq");
    await page.getByRole("button", { name: "Start level 1" }).click();
    const { puzzles } = (await dealtRound(request, player.id, "pattern-iq")) as PatternRound;
    await page.route("**/api/rounds/*", (route) => route.abort());
    await perfectPlay["pattern-iq"](page, { puzzles });
    await expect(page.getByRole("heading", { name: "This round isn't saved" })).toBeVisible();
    await page.unroute("**/api/rounds/*");
    await page.getByRole("button", { name: "Save again" }).click();
    await expect(page.getByTestId("score")).toBeVisible();
    await expect(page.getByText("100%")).toBeVisible();
  });
});

test("the library searches and filters", async ({ page }) => {
  await page.goto("/games");
  const cards = page.getByRole("main").getByRole("listitem");
  await expect(cards).toHaveCount(8);
  await page.getByRole("button", { name: "Logic", exact: true }).click();
  await expect(cards).toHaveCount(3);
  await page.getByRole("button", { name: "Demanding" }).click();
  await expect(page.getByRole("status")).toHaveText("1 of 8 games");
  await page.getByLabel("Search").fill("sudoku");
  await page.getByRole("button", { name: "Show all games" }).click();
  await expect(cards).toHaveCount(8);
});

test("an unknown game is a 404", async ({ page }) => {
  expect((await page.goto("/play/chess"))?.status()).toBe(404);
});

for (const theme of ["dark", "light"] as const) {
  test(`game screens fit and have no detectable accessibility problems (${theme})`, async ({ page }) => {
    test.slow();
    await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
    const scan = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
      const width = page.viewportSize()!.width;
      expect(await page.evaluate(() => document.documentElement.scrollWidth), where).toBeLessThanOrEqual(width);
    };
    await page.goto("/games");
    await scan("library");
    for (const { id } of games) {
      await page.goto(`/play/${id}`);
      await scan(`${id} start`);
      await page.getByRole("button", { name: "Start level 1" }).click();
      await expect(page.getByRole("button", { name: "Quit without scoring" })).toBeVisible();
      await page.locator("main [data-phase], main [data-ink], main [data-step], main [data-cell], main input, main [aria-label='Answers']").first().waitFor();
      await scan(`${id} playing`);
    }
  });
}
