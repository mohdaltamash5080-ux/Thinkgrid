import { expect, test } from "@playwright/test";
import { addScore, existingPlayer, signIn, sql } from "../support/players";

/** Breaks the server that every other test shares, so these run last, in their own project. */
const SUPABASE = "http://localhost:54399";
const player = { email: `serial-${crypto.randomUUID()}@example.com`, password: "correct horse battery", name: "Asha" };

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ request }) => {
  await request.post(`${SUPABASE}/test/user`, { data: player });
});
test.afterAll(async ({ request }) => {
  await request.post(`${SUPABASE}/test/config`, { data: { down: false } });
});

test("an outage shows a message, not a crash, and recovers", async ({ page, request }) => {
  await page.goto("/sign-in");
  await request.post(`${SUPABASE}/test/config`, { data: { down: true } });
  await page.getByLabel("Email").fill(player.email);
  await page.getByLabel("Password", { exact: true }).fill(player.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("aren't responding");
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start level 1" })).toBeVisible();

  await request.post(`${SUPABASE}/test/config`, { data: { down: false } });
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(player.email);
  await page.getByLabel("Password", { exact: true }).fill(player.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/dashboard");
});

for (const mode of ["invented", "garbage", "down"]) {
  test(`when Gemini is ${mode}, the built-in summary stays and nothing is kept`, async ({ page, request }) => {
    const someone = await existingPlayer(request);
    await addScore(request, someone.id, "stroop", 300);
    await signIn(page, someone.email);
    await expect(page).toHaveURL("/dashboard");
    await request.post(`${SUPABASE}/test/config`, { data: { gemini: mode } });
    await page.goto("/analytics");
    const summary = page.getByRole("region", { name: "Summary" });
    await expect(summary).toContainText("you finished 1 round");
    await page.getByRole("button", { name: "Have Gemini write it" }).click();
    await expect(summary).toContainText("still our own summary");
    await expect(summary).toContainText("you finished 1 round");
    await expect(page.getByText("9731")).toHaveCount(0);
    expect(await sql(request, "select 1 from ai_summaries where user_id = $1", [someone.id])).toEqual([]);

    // A game that can use Gemini still starts at once.
    await page.goto("/play/logic-detective");
    await page.getByRole("button", { name: "Start level 5" }).or(page.getByRole("button", { name: "Start level 1" })).click();
    await expect(page.getByText("Case 1 of 4")).toBeVisible();
  });
}

test("a match plays through with Realtime switched off", async ({ browser, request }) => {
  test.slow();
  await request.post(`${SUPABASE}/test/config`, { data: { realtime: false } });
  const enter = async (name: string) => {
    const { email } = await existingPlayer(request, name);
    const page = await (await browser.newContext()).newPage();
    await signIn(page, email);
    await expect(page).toHaveURL("/dashboard");
    return page;
  };
  const asha = await enter("Asha");
  const ben = await enter("Ben");
  await asha.goto("/live");
  await asha.getByRole("button", { name: "Open the room" }).click();
  const code = await asha.getByTestId("room-code").textContent();
  await ben.goto(`/live/${code}`);
  await asha.getByRole("button", { name: "Start the match" }).click({ timeout: 10_000 });
  for (const page of [asha, ben]) await page.getByRole("button", { name: "Stop here and keep my score" }).click({ timeout: 20_000 });
  // Neither answered anything.
  for (const page of [asha, ben]) await expect(page.getByTestId("outcome")).toHaveText("A draw", { timeout: 10_000 });
});
