/**
 * Checks that .env.local points at a Supabase project that is set up for ThinkGrid.
 * Reads only, apart from one row in the rate limit table. Never prints a key.
 *   npm run check:supabase
 */
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
const secret = process.env.SUPABASE_SECRET_KEY?.trim();

let failed = false;
const report = (ok, good, fix) => {
  failed ||= !ok;
  console.log(ok ? `OK    ${good}` : `FIX   ${fix}`);
  return ok;
};

if (!report(Boolean(url && publishable && secret), "All three Supabase settings are filled in", "Fill in the three Supabase settings in .env.local, in the same folder as package.json")) process.exit(1);

async function call(path, key, body) {
  // Older keys are tokens and go in both headers. Newer sb_ keys go in apikey only.
  const headers = { apikey: key, ...(key.startsWith("sb_") ? {} : { Authorization: `Bearer ${key}` }), ...(body && { "Content-Type": "application/json" }) };
  try {
    const response = await fetch(`${url}${path}`, { method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
    return { status: response.status, data: await response.json().catch(() => null) };
  } catch {
    return { status: 0, data: null };
  }
}

const games = await call("/rest/v1/games?select=id&is_active=eq.true", publishable);
if (!report(games.status !== 0, "The project answers", "Nothing answered at NEXT_PUBLIC_SUPABASE_URL. Check the address, and that the project isn't paused")) process.exit(1);
if (!report(games.status !== 401, "The publishable key is accepted", "The publishable key was refused. Copy it again from Project Settings, API Keys")) process.exit(1);
if (!report(games.status === 200 && games.data?.length === 8, "The tables are there, with all eight games", "The tables are missing or incomplete. Run supabase/setup.sql in the SQL Editor of a new project")) process.exit(1);

const limit = await call("/rest/v1/rpc/take_rate_limit", secret, { p_bucket: "setup-check", p_limit: 1000, p_window_seconds: 3600 });
report(limit.status === 200, "The secret key works", "The secret key was refused. Copy it again, and check it isn't the publishable key");
const latest = await call("/rest/v1/ai_puzzles?select=id&limit=1", secret);
report(latest.status === 200, "The newest database file has been run", "Run 20261227000000_adaptive_and_ai.sql, the last file in supabase/migrations");
const seeds = await call("/rest/v1/challenges?select=seed&limit=1", publishable);
report(seeds.status !== 200, "Puzzle answers are hidden from the browser", "The browser can read puzzle seeds. Don't go live: run setup.sql again in a new project");

console.log(failed ? "\nFix the lines above, then run this again." : "\nReady. Start the app, sign up once and play a round to finish the check.");
process.exit(failed ? 1 : 0);
