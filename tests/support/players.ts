import { type APIRequestContext, expect, type Page } from "@playwright/test";
import type { GameId } from "../../src/config/games";

export const SUPABASE = "http://localhost:54399";
export const PASSWORD = "correct horse battery";

/** A confirmed account, created directly in the stand-in Supabase. */
export async function existingPlayer(request: APIRequestContext, name = "Asha") {
  const email = `player-${crypto.randomUUID()}@example.com`;
  const response = await request.post(`${SUPABASE}/test/user`, { data: { email, password: PASSWORD, name } });
  return { email, id: ((await response.json()) as { id: string }).id };
}

export async function sql<T = Record<string, unknown>>(request: APIRequestContext, text: string, params: unknown[]) {
  const response = await request.post(`${SUPABASE}/test/sql`, { data: { sql: text, params } });
  expect(response.ok()).toBe(true);
  return (await response.json()) as T[];
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** In the header on wide screens, and in Settings on phones. */
export async function signOut(page: Page) {
  if (await page.getByRole("navigation", { name: "Tabs" }).isVisible()) await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL("/");
}

/** A different address for each test, so rate limits never overlap. */
export function randomIp() {
  const part = () => Math.floor(Math.random() * 254) + 1;
  return `10.${part()}.${part()}.${part()}`;
}

/** A finished round, written straight to the database. */
export async function addScore(request: APIRequestContext, user: string, game: GameId, score: number, daysAgo = 0, reaction: number | null = null) {
  const id = crypto.randomUUID();
  const at = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  await sql(request, `insert into game_sessions (id, user_id, game_id, difficulty, seed, started_at, expires_at)
    values ($1, $2, $3, 1, 1, $4::timestamptz, $4::timestamptz + interval '10 minutes')`, [id, user, game, at]);
  await sql(request, `insert into game_scores (session_id, user_id, game_id, score, rating_points, accuracy, duration_ms, median_reaction_ms, input_log, created_at)
    values ($1, $2, $3, $4::int, $4::int, 0.8, 90000, $5, '[]', $6)`, [id, user, game, score, reaction, at]);
}
