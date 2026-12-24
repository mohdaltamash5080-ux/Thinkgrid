import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { SUPABASE_STUB } from "../support/supabase-stub.mjs";

const HARDENING = "20261229000000_hardening.sql";
const id = (n: number) => `0000000${n}-0000-4000-8000-000000000000`;
const read = (name: string) => readFileSync(`supabase/migrations/${name}`, "utf8");

/** The all-time leaderboard, worked out the slow way from every round. */
const BY_HAND = (game: string | null) => `
  select user_id, sum(points)::int as points from (
    select user_id, game_id, max(${game ? "score" : "rating_points"}) as points from game_scores
    ${game ? `where game_id = '${game}'` : ""} group by user_id, game_id) b
  group by user_id order by points desc, user_id`;

it("all-time leaderboards match a full recount, before and after the change and after a deleted account", async () => {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  const files = readdirSync("supabase/migrations").sort();
  for (const name of files.filter((name) => name < HARDENING)) await db.exec(read(name));
  await db.exec([1, 2, 3, 4, 5].map((n) => `insert into auth.users (id) values ('${id(n)}');`).join(""));

  const games = ["stroop", "sudoku", "pattern-iq"];
  let turn = 7;
  const play = async (rounds: number) => {
    for (let i = 0; i < rounds; i++) {
      turn = (turn * 1103 + 377) % 9973; // repeatable, and varied enough
      const game = games[turn % 3]!;
      const user = id(1 + (turn % 5));
      const points = turn % 1000;
      const session = (await db.query<{ id: string }>(
        `insert into game_sessions (user_id, game_id, difficulty, seed, expires_at) values ($1, $2, 1, 1, now() + interval '1 hour') returning id`, [user, game],
      )).rows[0]!.id;
      await db.query("select finish_round($1, $2, $3, $4, 0.5, 1000, null, 0, '{}')", [user, session, points, (points * 7) % 1000]);
    }
  };
  const agree = async () => {
    for (const game of [null, "stroop"]) {
      const board = await db.query("select user_id, points::int from get_leaderboard($1) order by points desc, user_id", [game]);
      expect(board.rows).toEqual((await db.query(BY_HAND(game))).rows);
    }
  };

  await play(40);
  await agree();
  await db.exec(read(HARDENING));
  await agree();
  await play(60);
  await agree();
  await db.exec("delete from game_scores where session_id in (select session_id from game_scores order by score desc limit 9)");
  await agree();
  await db.query("delete from auth.users where id = $1", [id(2)]);
  await agree();
  // Asking from a moment before every round must give the same answer by the other route.
  const [a, b] = [await db.query("select * from get_leaderboard()"), await db.query("select * from get_leaderboard(null, '2000-01-01')")];
  expect(a.rows).toEqual(b.rows);
});
