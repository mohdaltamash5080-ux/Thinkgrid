import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import type { PatternRound } from "../../src/games/pattern-iq/round";
import { dealtRound, perfectPlay } from "../support/perfect-play";
import { addScore, existingPlayer, randomIp, signIn, sql } from "../support/players";

test.use({ extraHTTPHeaders: async ({}, provide) => provide({ "x-forwarded-for": randomIp() }) });

const noProblems = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
};

test("Gemini's sound case is stocked, dealt once, solved and saved; the ambiguous one never appears", async ({ page, request }) => {
  const player = await existingPlayer(request);
  await signIn(page, player.email);
  await expect(page).toHaveURL("/dashboard");

  // The first round starts straight away from the built-in generator, and stocks the shelf behind it.
  await page.goto("/play/logic-detective");
  await page.getByRole("button", { name: "Start level 1" }).click();
  await expect(page.getByText("Case 1 of 4")).toBeVisible();
  await expect(async () => {
    const stored = await sql<{ intro: string }>(request, "select content ->> 'intro' as intro from ai_puzzles where level = 1", []);
    expect(stored).toHaveLength(1);
    expect(stored[0]!.intro).toContain("the lighthouse");
  }).toPass();

  await page.getByRole("button", { name: "Quit without scoring" }).click();
  // Clear the memory of round one in case another test had already stocked the shelf.
  await sql(request, "delete from seen_puzzles where user_id = $1", [player.id]);
  await page.getByRole("button", { name: "Start level 1" }).click();
  await expect(page.getByText("Written by Gemini, solved and checked by ThinkGrid.")).toBeVisible();
  await expect(page.getByText("were at the lighthouse")).toBeVisible();
  await perfectPlay["logic-detective"](page, await dealtRound(request, player.id, "logic-detective"));
  await expect(page.getByTestId("score")).toBeVisible();
  await expect(page.getByText("100%")).toBeVisible();

  await page.goto("/play/logic-detective");
  await page.getByRole("radio", { name: "1", exact: true }).check({ force: true });
  await page.getByRole("button", { name: "Start level 1" }).click();
  await expect(page.getByText("Case 1 of 4")).toBeVisible();
  await expect(page.getByText("Written by Gemini")).toHaveCount(0);
});

async function answerWrongly(page: Page, puzzles: PatternRound["puzzles"]) {
  for (const [i, puzzle] of puzzles.entries()) {
    await expect(page.getByText(`Sequence ${i + 1} of 8`)).toBeVisible();
    await page.waitForTimeout(320);
    const choice = i === 0 ? (puzzle.answerIndex + 1) % 4 : puzzle.answerIndex;
    await page.getByRole("group", { name: "Answers" }).getByRole("button").nth(choice).click();
  }
  await expect(page.getByTestId("score")).toBeVisible();
}

test("a wrong answer is explained by the game, and again by Gemini on request", async ({ page, request }) => {
  const player = await existingPlayer(request);
  await signIn(page, player.email);
  await expect(page).toHaveURL("/dashboard");
  await page.goto("/play/pattern-iq");
  await page.getByRole("button", { name: "Start level 1" }).click();
  await answerWrongly(page, ((await dealtRound(request, player.id, "pattern-iq")) as PatternRound).puzzles);

  await expect(page.getByText(/in the gap the steps would be|Following both cycles/)).toHaveCount(1);
  await page.getByRole("button", { name: "Explain it another way" }).click();
  await expect(page.getByText("looks right at a first glance")).toBeVisible();
  await expect(page.getByText("Written by Gemini, so it may contain mistakes.")).toBeVisible();
  expect(await sql(request, "select question from round_notes join game_sessions on id = session_id where user_id = $1", [player.id])).toEqual([{ question: 0 }]);
  await noProblems(page);

  // Someone else cannot ask about this round, and a right answer has nothing to explain.
  const [round] = await sql<{ id: string }>(request, "select id from game_sessions where user_id = $1", [player.id]);
  expect((await page.request.post(`/api/rounds/${round!.id}/explain`, { data: { question: 1 } })).status()).toBe(400);
  const stranger = await existingPlayer(request, "Stranger");
  await page.context().clearCookies();
  await signIn(page, stranger.email);
  await expect(page).toHaveURL("/dashboard");
  expect((await page.request.post(`/api/rounds/${round!.id}/explain`, { data: { question: 0 } })).status()).toBe(400);
});

test("guests get the game's own explanation and no Gemini button", async ({ page }) => {
  await page.goto("/play/logic-detective");
  await page.getByRole("button", { name: "Start level 1" }).click();
  for (let i = 1; i <= 4; i++) {
    await expect(page.getByText(`Case ${i} of 4`)).toBeVisible();
    await page.getByRole("group", { name: "Answers" }).getByRole("button").first().click();
  }
  const review = page.getByRole("region", { name: "How each one worked" });
  const wrong = await review.getByText("Wrong", { exact: true }).count();
  await expect(review.getByText(/Everyone had one item/)).toHaveCount(wrong);
  await expect(page.getByRole("button", { name: "Explain it another way" })).toHaveCount(0);
});

test("the summary is ours until Gemini's passes the checks, and then lasts the day", async ({ page, request }) => {
  const player = await existingPlayer(request);
  await signIn(page, player.email);
  await expect(page).toHaveURL("/dashboard");
  for (let i = 0; i < 4; i++) await addScore(request, player.id, "stroop", 300 + i, i);
  await page.goto("/analytics");
  const summary = page.getByRole("region", { name: "Summary" }).filter({ visible: true });
  await expect(summary).toContainText("In the last 30 days you finished 4 rounds across 1 game");
  await expect(summary).toContainText("without your name or email");
  await noProblems(page);
  await page.getByRole("button", { name: "Have Gemini write it" }).click();
  await expect(summary).toContainText("You came back to one game for 4 rounds");
  await expect(summary).toContainText("Written by Gemini today");
  await page.reload();
  await expect(summary).toContainText("You came back to one game for 4 rounds");
  await expect(summary.getByRole("link", { name: "Play Stroop Challenge" })).toBeVisible();
});

test("the level follows recent rounds, on the result, the start screen and the dashboard", async ({ page, request }) => {
  const player = await existingPlayer(request);
  await signIn(page, player.email);
  await expect(page).toHaveURL("/dashboard");
  await page.goto("/play/pattern-iq");
  await expect(page.getByText("Suggested: level 1.")).toBeVisible();
  await page.getByRole("button", { name: "Start level 1" }).click();
  await perfectPlay["pattern-iq"](page, await dealtRound(request, player.id, "pattern-iq"));
  await expect(page.getByText("Your last round was close to perfect.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play level 2" })).toBeVisible();

  await page.goto("/play/pattern-iq");
  await expect(page.getByText("Suggested: level 2.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start level 2" })).toBeVisible();

  // Two poor rounds bring it back down.
  for (const minutes of [2, 1]) {
    await addScore(request, player.id, "pattern-iq", 20, -minutes / 1440);
    await sql(request, "update game_sessions set difficulty = 2 where user_id = $1 and difficulty = 1 and id in (select session_id from game_scores where score = 20)", [player.id]);
  }
  await page.goto("/play/pattern-iq");
  await expect(page.getByText("One level down should flow better.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start level 1" })).toBeVisible();
});
