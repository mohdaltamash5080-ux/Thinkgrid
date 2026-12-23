import AxeBuilder from "@axe-core/playwright";
import { type APIRequestContext, type Browser, expect, type Page, test } from "@playwright/test";
import type { GameId } from "../../src/config/games";
import { liveGameIds } from "../../src/games/partial";
import { dealtRound, perfectPlay } from "../support/perfect-play";
import { existingPlayer, randomIp, signIn, sql } from "../support/players";

/** Two players, each in a browser of their own. */
async function newPlayer(browser: Browser, request: APIRequestContext, name: string) {
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  const { email, id } = await existingPlayer(request, name);
  await signIn(page, email);
  await expect(page).toHaveURL("/dashboard");
  return { page, id, context, problems };
}

async function openRoom(page: Page, { game = "stroop" as GameId, level = 1, open = false } = {}) {
  await page.goto("/live");
  await page.getByLabel("Game", { exact: true }).selectOption(game);
  await page.getByText(String(level), { exact: true }).first().click();
  if (open) await page.getByText("Public", { exact: true }).click();
  await page.getByRole("button", { name: "Open the room" }).click();
  await expect(page.getByTestId("room-code")).toBeVisible();
  return (await page.getByTestId("room-code").textContent())!;
}

async function startTogether(host: Page, guest: Page, code: string) {
  await guest.goto(`/live/${code}`);
  await expect(guest.getByText("to start.")).toBeVisible();
  await host.getByRole("button", { name: /Start the match|Play again/ }).click();
}

const outcome = (page: Page) => page.getByTestId("outcome");
const scores = (page: Page) => page.getByRole("list", { name: "Live scores" }).getByRole("listitem");

test("a rated match: same puzzle, live scores, a winner, ratings and history", async ({ browser, request, isMobile }) => {
  test.skip(isMobile, "Played once; layout is checked separately.");
  test.slow();
  const [asha, ben] = await Promise.all([newPlayer(browser, request, "Asha"), newPlayer(browser, request, "Ben")]);
  const code = await openRoom(asha.page, { open: true });

  // Ben finds it in the list of open rooms.
  await ben.page.goto("/live");
  await ben.page.getByRole("link", { name: "Join Asha's room" }).first().click();
  await expect(asha.page.getByRole("button", { name: "Start the match" })).toBeEnabled();
  await expect(ben.page.getByTestId("room-code")).toHaveText(code);
  await asha.page.getByRole("button", { name: "Start the match" }).click();
  await expect(ben.page.getByRole("heading", { name: "Stroop Challenge, level 1" })).toBeVisible();

  await expect(asha.page.getByText("Word 1 of 20")).toBeVisible({ timeout: 15_000 });
  await expect(ben.page.getByText("Word 1 of 20")).toBeVisible({ timeout: 1000 });
  const ink = (page: Page) => page.locator("[data-ink]").getAttribute("data-ink");
  expect(await ink(asha.page)).toBe(await ink(ben.page));

  await perfectPlay.stroop(asha.page, await dealtRound(request, asha.id, "stroop"));
  await expect(asha.page.getByText("Waiting for Ben.")).toBeVisible();
  // Ben, still playing, sees that Asha has finished and what she scored.
  await expect(scores(ben.page).nth(1)).toContainText("Finished");
  await expect(scores(ben.page).nth(1)).not.toContainText(/^Asha0/);
  await ben.page.getByRole("button", { name: "Stop here and keep my score" }).click();

  await expect(outcome(asha.page)).toHaveText("You won");
  await expect(outcome(ben.page)).toHaveText("Asha won");
  await expect(asha.page.getByText("Rating 1,216, +16")).toBeVisible();
  await expect(ben.page.getByText("Rating 1,184, −16")).toBeVisible();

  await asha.page.goto("/live");
  await expect(asha.page.getByText("Won against Ben")).toBeVisible();
  await expect(asha.page.getByText("1 won, 0 lost, 0 drawn")).toBeVisible();
  await asha.page.goto("/leaderboard?game=stroop&period=rating");
  await expect(asha.page.getByRole("row", { name: /Asha \(you\)/ })).toContainText("1,216");
  expect([...asha.problems, ...ben.problems]).toEqual([]);
});

for (const game of liveGameIds.filter((id) => id !== "stroop")) {
  test(`${game} can be played live from start to finish`, async ({ browser, request, isMobile }) => {
    test.skip(isMobile, "The same code runs at every size.");
    test.slow();
    const [asha, ben] = await Promise.all([newPlayer(browser, request, "Asha"), newPlayer(browser, request, "Ben")]);
    await startTogether(asha.page, ben.page, await openRoom(asha.page, { game }));
    await expect(scores(asha.page).first()).toBeVisible({ timeout: 15_000 });
    await ben.page.getByRole("button", { name: "Stop here and keep my score" }).click();
    await perfectPlay[game](asha.page, await dealtRound(request, asha.id, game));
    await expect(outcome(asha.page)).toHaveText("You won", { timeout: 15_000 });
    await expect(outcome(ben.page)).toHaveText("Asha won");
    await expect(asha.page.getByText("A friendly match, so ratings don't change.")).toBeVisible();
    // The live score was climbing, and the answers were locked in along the way.
    const [row] = await sql<{ progress_count: number; live_score: number }>(request, "select progress_count, live_score from match_players where user_id = $1", [asha.id]);
    expect(row!.progress_count).toBeGreaterThan(0);
    expect(row!.live_score).toBeGreaterThan(150);
    expect([...asha.problems, ...ben.problems]).toEqual([]);
  });
}

test("reloading part-way keeps the answers already given, and only those", async ({ browser, request, isMobile }) => {
  test.skip(isMobile, "No layout involved.");
  test.slow();
  const [asha, ben] = await Promise.all([newPlayer(browser, request, "Asha"), newPlayer(browser, request, "Ben")]);
  await startTogether(asha.page, ben.page, await openRoom(asha.page));
  const round = (await dealtRound(request, asha.id, "stroop")) as { trials: { ink: number }[] };
  for (let i = 0; i < 4; i++) {
    await expect(asha.page.getByText(`Word ${i + 1} of 20`)).toBeVisible({ timeout: 15_000 });
    await asha.page.waitForTimeout(300);
    await asha.page.keyboard.press(String(round.trials[i]!.ink + 1));
  }
  await expect(scores(ben.page).nth(1)).toContainText(/[1-9]\d* ?.*done/);
  await asha.page.reload();
  await expect(asha.page.getByText("You left the page during the match")).toBeVisible();
  await ben.page.getByRole("button", { name: "Stop here and keep my score" }).click();
  await expect(outcome(asha.page)).toHaveText("You won");
  const [saved] = await sql<{ accuracy: string }>(request, "select accuracy from game_scores where user_id = $1", [asha.id]);
  expect(Number(saved!.accuracy)).toBeGreaterThan(0.1);
  expect(Number(saved!.accuracy)).toBeLessThanOrEqual(0.2);
});

test("a dropped connection is survived, and a long absence forfeits", async ({ browser, request, isMobile }) => {
  test.skip(isMobile, "No layout involved.");
  test.slow();
  const [asha, ben] = await Promise.all([newPlayer(browser, request, "Asha"), newPlayer(browser, request, "Ben")]);
  await startTogether(asha.page, ben.page, await openRoom(asha.page, { game: "mental-maths" }));
  await expect(asha.page.getByText("Question 1 of 12")).toBeVisible({ timeout: 15_000 });
  await asha.context.setOffline(true);
  await expect(asha.page.getByText("Connection lost.")).toBeVisible();
  const round = await dealtRound(request, asha.id, "mental-maths");
  await perfectPlay["mental-maths"](asha.page, round);
  await asha.context.setOffline(false);
  await expect(asha.page.getByText("Waiting for Ben.")).toBeVisible({ timeout: 10_000 });

  // Ben closes his browser. Time is moved on, rather than waited for.
  await ben.context.close();
  await sql(request, "update room_members set last_seen_at = now() - interval '31 seconds' where user_id = $1", [ben.id]);
  await expect(outcome(asha.page)).toHaveText("You won", { timeout: 10_000 });
  await expect(asha.page.getByText("Didn't finish")).toBeVisible();
});

test("the server refuses early puzzles, changed answers, impossible speed and other people's matches", async ({ browser, request, isMobile }) => {
  test.skip(isMobile, "No interface involved.");
  test.slow();
  const [asha, ben, cara] = await Promise.all(["Asha", "Ben", "Cara"].map((name) => newPlayer(browser, request, name)));
  const code = await openRoom(asha!.page);
  await startTogether(asha!.page, ben!.page, code);
  await expect(ben!.page.getByRole("heading", { name: "Stroop Challenge, level 1" })).toBeVisible();
  const [row] = await sql<{ match_id: string; session_id: string }>(request, "select match_id, session_id from match_players where user_id = $1", [ben!.id]);
  const send = async (page: Page, data: object, url = `/api/matches/${row!.match_id}`) => {
    const reply = await page.request.post(url, { data });
    return [reply.status(), ((await reply.json()) as { error?: { code: string } }).error?.code];
  };
  expect(await send(ben!.page, { action: "puzzle" })).toEqual([425, "not_ready"]);
  expect(await send(cara!.page, { action: "puzzle" })).toEqual([409, "closed"]);
  expect(await send(cara!.page, { action: "sync" }, `/api/live/${code}`)).toEqual([200, undefined]);

  await expect(ben!.page.getByText("Word 1 of 20")).toBeVisible({ timeout: 15_000 });
  const progress = (answers: (number | null)[], times: number[]) => send(ben!.page, { action: "progress", code, moves: { answers, times } });
  expect(await progress(new Array<number>(19).fill(0), new Array<number>(19).fill(900))).toEqual([422, "implausible"]);
  expect((await progress([0], [400]))[0]).toBe(200);
  expect(await progress([1], [400])).toEqual([400, "bad_request"]);
  expect(await send(ben!.page, { action: "finish", code, moves: { answers: new Array<number>(20).fill(1), times: new Array<number>(20).fill(400) } })).toEqual([400, "bad_request"]);
  // The ordinary way of ending a round would skip all of this, so it is shut.
  expect(await send(ben!.page, { moves: { answers: [], times: [] } }, `/api/rounds/${row!.session_id}`)).toEqual([409, "closed"]);
});

test("changes arrive over Realtime, without waiting for the next request", async ({ browser, request, isMobile }) => {
  test.skip(isMobile, "No layout involved.");
  const asha = await newPlayer(browser, request, "Asha");
  const heard: string[] = [];
  asha.page.on("websocket", (socket) => socket.on("framereceived", ({ payload }) => void heard.push(String(payload))));
  const code = await openRoom(asha.page);
  await expect.poll(() => heard.some((text) => text.includes("phx_reply"))).toBe(true);
  const ben = await newPlayer(browser, request, "Ben");
  await ben.page.goto(`/live/${code}`);
  await expect(asha.page.getByRole("button", { name: "Start the match" })).toBeEnabled({ timeout: 2500 });
  const message = heard.find((text) => text.includes("changed"));
  expect(message).toBeDefined();
  // Only "look again". Nothing about the room or who is in it.
  expect(message).not.toContain("Ben");
});

test("invitations, the host's controls and a full room", async ({ browser, request, isMobile }) => {
  test.skip(isMobile, "Layout is checked separately.");
  const [asha, ben, cara] = await Promise.all(["Asha", "Ben", "Cara"].map((name) => newPlayer(browser, request, name)));
  const username = `ben_${ben!.id.slice(0, 8)}`;
  await sql(request, "update profiles set username = $1 where id = $2", [username, ben!.id]);
  const code = await openRoom(asha!.page);
  await expect(asha!.page.getByRole("button", { name: "Start the match" })).toBeDisabled();
  await asha!.page.getByLabel("Invite a player by username").fill(username);
  await asha!.page.getByRole("button", { name: "Invite" }).click();
  await expect(asha!.page.getByText(`If there's a player called ${username}`)).toBeVisible();

  await ben!.page.goto("/live");
  await expect(ben!.page.getByText("Asha invited you")).toBeVisible();
  await ben!.page.getByRole("region", { name: "Invitations" }).getByRole("link", { name: "Join" }).click();
  await expect(ben!.page.getByText("Waiting for Asha to start.")).toBeVisible();
  await expect(ben!.page.getByRole("button", { name: "Start the match" })).toHaveCount(0);

  await asha!.page.getByLabel("Game", { exact: true }).selectOption("pattern-iq");
  await expect(ben!.page.getByRole("heading", { name: "Pattern IQ" })).toBeVisible();

  // By typing the code in lower case, with a space.
  await cara!.page.goto("/live");
  await cara!.page.getByLabel("Join with a code").fill(`${code.slice(0, 3)} ${code.slice(3)}`.toLowerCase());
  await cara!.page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(cara!.page.getByText("That room is full.")).toBeVisible();

  await asha!.page.getByRole("button", { name: "Leave the room" }).click();
  await expect(asha!.page).toHaveURL("/live");
  // Ben is host now, and there's a place for Cara.
  await expect(ben!.page.getByText("Waiting for someone to join.")).toBeVisible();
  await cara!.page.getByRole("button", { name: "Try to join again" }).click();
  await expect(ben!.page.getByRole("button", { name: "Start the match" })).toBeEnabled();
});

test("an invite link leads a signed-out friend through sign-in and into the room", async ({ browser, page, request }) => {
  const asha = await newPlayer(browser, request, "Asha");
  const code = await openRoom(asha.page);
  const ben = await existingPlayer(request, "Ben");
  await page.goto(`/live/${code}`);
  await expect(page.getByRole("heading", { name: `You're invited to room ${code}` })).toBeVisible();
  await page.getByRole("link", { name: "Sign in to play" }).click();
  await page.getByLabel("Email").fill(ben.email);
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`/live/${code}`);
  await expect(page.getByText("Waiting for Asha to start.")).toBeVisible();
});

test("the lobby and a room fit the screen and have no detectable accessibility problems", async ({ browser, request }) => {
  const asha = await newPlayer(browser, request, "Asha");
  const check = async () => {
    for (const width of [320, 390, 1280]) {
      await asha.page.setViewportSize({ width, height: 720 });
      expect(await asha.page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    const { violations } = await new AxeBuilder({ page: asha.page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
  };
  await asha.page.goto("/live");
  await check();
  await openRoom(asha.page);
  await check();
});
