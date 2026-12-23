import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { achievements } from "../../src/lib/achievements";
import { planChallenge } from "../../src/lib/challenges";
import { SUPABASE_STUB } from "../support/supabase-stub.mjs";

/** Runs the real migrations on an in-process Postgres, on top of a stub of what Supabase provides. */

const ASHA = "00000000-0000-4000-8000-000000000001";
const BEN = "11111111-0000-4000-8000-000000000002";
const ROOM = "aaaaaaaa-0000-4000-8000-000000000001";

let db: PGlite;

async function as<T = Record<string, unknown>>(role: string, uid: string | null, sql: string) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}; set local test.uid = '${uid ?? ""}';`);
    return (await tx.query<T>(sql)).rows;
  });
}

let sessions = 0;
async function score(user: string, game: string, points: number, reaction: number | null = null) {
  const id = `bbbbbbbb-0000-4000-8000-${String(++sessions).padStart(12, "0")}`;
  await as("service_role", null, `insert into game_sessions (id, user_id, game_id, difficulty, seed, expires_at)
    values ('${id}', '${user}', '${game}', 1, 1, now() + interval '10 minutes')`);
  await as("service_role", null, `insert into game_scores
    (session_id, user_id, game_id, score, rating_points, accuracy, duration_ms, median_reaction_ms, input_log)
    values ('${id}', '${user}', '${game}', ${points}, ${points}, 0.5, 1000, ${reaction}, '[]')`);
  return id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  for (const file of readdirSync("supabase/migrations").sort()) {
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.exec(`insert into auth.users values ('${ASHA}'), ('${BEN}');`);
  await score(ASHA, "memory-matrix", 300, 420);
  await score(ASHA, "memory-matrix", 200, 390);
  await score(ASHA, "pattern-iq", 100);
  await score(BEN, "memory-matrix", 350);
});

describe("setup.sql", () => {
  it("is every migration, in order, and runs in one go", async () => {
    const setup = readFileSync("supabase/setup.sql", "utf8");
    let from = 0;
    for (const file of readdirSync("supabase/migrations").sort()) {
      const at = setup.indexOf(readFileSync(`supabase/migrations/${file}`, "utf8"), from);
      expect(at, `${file} is missing or out of date in setup.sql`).toBeGreaterThanOrEqual(from);
      from = at + 1;
    }
    const fresh = new PGlite();
    await fresh.exec(SUPABASE_STUB);
    await fresh.transaction((tx) => tx.exec(setup));
    expect((await fresh.query("select 1 from games where is_active")).rows).toHaveLength(8);
    await fresh.close();
  });
});

describe("structure", () => {
  it("has Row Level Security on every public table", async () => {
    const { rows } = await db.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity");
    expect(rows).toEqual([]);
  });

  it("creates a profile and progress row for each new account", async () => {
    expect(await as("authenticated", ASHA, "select user_id from player_progress")).toEqual([{ user_id: ASHA }]);
    expect(await as("anon", null, "select id from profiles")).toHaveLength(2);
  });

  it.each([
    [{ display_name: "  Asha \n Rao " }, "Asha Rao"],
    [{ full_name: "From Google" }, "From Google"],
    [{ display_name: "x".repeat(500) }, "x".repeat(40)],
    [{ display_name: "\t \n" }, "New player"],
    [{ display_name: { nested: true } }, '{"nested": true}'],
    [{}, "New player"],
  ])("makes a safe display name from %j", async (meta, expected) => {
    const id = crypto.randomUUID();
    await db.query("insert into auth.users values ($1, $2)", [id, meta]);
    const { rows } = await db.query("select display_name from profiles where id = $1", [id]);
    await db.query("delete from auth.users where id = $1", [id]);
    expect(rows).toEqual([{ display_name: expected }]);
  });

  it("refuses a second score for a session, and one filed under another player", async () => {
    const id = await score(BEN, "stroop", 10);
    const insert = (user: string) => as("service_role", null, `insert into game_scores
      (session_id, user_id, game_id, score, rating_points, accuracy, duration_ms, input_log)
      values ('${id}', '${user}', 'stroop', 999, 999, 1, 1, '[]')`);
    await expect(insert(BEN)).rejects.toThrow(/duplicate key/);
    await db.query(`delete from game_scores where session_id = '${id}'`);
    await expect(insert(ASHA)).rejects.toThrow(/foreign key/);
  });

  it("rolls scores up by day", async () => {
    const rows = await as("authenticated", ASHA, "select rounds, best_score, best_reaction_ms from performance_history where game_id = 'memory-matrix'");
    expect(rows).toEqual([{ rounds: 2, best_score: 300, best_reaction_ms: 390 }]);
  });
});

describe("what a signed-in browser cannot do", () => {
  const denied = /permission denied/;

  it.each([
    ["insert a score", "insert into game_scores (session_id) values (gen_random_uuid())"],
    ["raise its XP", "update player_progress set xp = 999999"],
    ["raise its rating", "update player_rankings set rating = 3000"],
    ["read a session seed", "select seed from game_sessions"],
    ["read a challenge seed", "select seed from challenges"],
    ["read a match seed", "select seed from multiplayer_matches"],
    ["change its account id", "update profiles set id = gen_random_uuid()"],
    ["read rate limits", "select * from rate_limits"],
    ["start a round directly", `select start_round('${ASHA}', 'sudoku', 1, 1, 1, 600)`],
    ["finish a round directly", `select finish_round('${ASHA}', gen_random_uuid(), 1000, 1000, 1, 1, null, 9999, '{}')`],
    ["award itself achievements", `select award_achievements('${ASHA}', array['flawless'])`],
    ["read another player's facts", `select get_player_facts('${BEN}')`],
    ["start a challenge directly", `select start_challenge('${ASHA}', gen_random_uuid(), 1, 60)`],
    ["reset its own rate limit", "select take_rate_limit('x', 1, 60)"],
  ])("cannot %s", async (_, sql) => {
    await expect(as("authenticated", ASHA, sql)).rejects.toThrow(denied);
  });

  it("sees only its own scores", async () => {
    const rows = await as<{ user_id: string }>("authenticated", ASHA, "select user_id from game_scores");
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([ASHA]));
  });

  it("can rename itself but not another player", async () => {
    const rename = (id: string) => as("authenticated", ASHA, `update profiles set display_name = 'Asha' where id = '${id}' returning id`);
    expect(await rename(ASHA)).toHaveLength(1);
    expect(await rename(BEN)).toHaveLength(0);
  });
});

describe("rooms", () => {
  it("hides a private room from anyone who is not in it", async () => {
    await as("service_role", null, `insert into multiplayer_rooms (id, code, host_id, game_id) values ('${ROOM}', 'ABC234', '${ASHA}', 'stroop')`);
    await as("service_role", null, `insert into room_members (room_id, user_id) values ('${ROOM}', '${ASHA}')`);
    expect(await as("authenticated", ASHA, "select code from multiplayer_rooms")).toHaveLength(1);
    expect(await as("authenticated", ASHA, "select user_id from room_members")).toHaveLength(1);
    expect(await as("authenticated", BEN, "select code from multiplayer_rooms")).toHaveLength(0);
  });
});

describe("rounds", () => {
  const CAL = "22222222-0000-4000-8000-000000000003";
  const start = async (game = "sudoku") =>
    (await as<{ id: string }>("service_role", null, `select start_round('${CAL}', '${game}', 3, 7, 1, 600) ->> 'id' as id`))[0]!.id;
  const finish = async (id: string, points: number, user = CAL) =>
    (await as<{ r: { previousBest: number | null; xp: number; streak: number } | null }>("service_role", null,
      `select finish_round('${user}', '${id}', ${points}, ${points}, 0.9, 5000, null, 20, '{}') as r`))[0]!.r;
  const lastPlayed = (sql: string) => db.query(`update player_progress set ${sql} where user_id = '${CAL}'`);

  beforeAll(() => db.query(`insert into auth.users values ('${CAL}')`));
  afterAll(() => db.query(`delete from auth.users where id = '${CAL}'`));

  it("saves once, and never twice", async () => {
    const id = await start();
    expect(await finish(id, 400)).toEqual({ previousBest: null, xp: 20, streak: 1, challengeXp: 0 });
    expect(await finish(id, 900)).toBeNull();
    expect(await finish(await start(), 300)).toEqual({ previousBest: 400, xp: 40, streak: 1, challengeXp: 0 });
  });

  it("closes the earlier round of the same game, but not of another", async () => {
    const [first, other, second] = [await start(), await start("stroop"), await start()];
    expect(await finish(first, 1)).toBeNull();
    expect(await finish(other, 1)).not.toBeNull();
    expect(await finish(second, 1)).not.toBeNull();
  });

  it("refuses an expired round, and another player's", async () => {
    const id = await start();
    expect(await finish(id, 1, ASHA)).toBeNull();
    await db.query(`update game_sessions set started_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' where id = '${id}'`);
    expect(await finish(id, 1)).toBeNull();
  });

  it("grows a streak from yesterday, restarts it after a gap, and ignores a zero", async () => {
    await lastPlayed("current_streak = 4, longest_streak = 4, last_played_on = (now() at time zone 'utc')::date - 1");
    expect((await finish(await start(), 0))!.streak).toBe(4);
    expect((await finish(await start(), 10))!.streak).toBe(5);
    await lastPlayed("last_played_on = (now() at time zone 'utc')::date - 2");
    expect((await finish(await start(), 10))!.streak).toBe(1);
    const { rows } = await db.query(`select longest_streak from player_progress where user_id = '${CAL}'`);
    expect(rows).toEqual([{ longest_streak: 5 }]);
  });

  it("keeps personal bests personal", async () => {
    const best = (await as<{ b: Record<string, number> }>("authenticated", CAL, "select get_personal_bests() as b"))[0]!.b;
    expect(best).toMatchObject({ sudoku: 400 });
    expect(best).not.toHaveProperty("memory-matrix");
  });
});

describe("progress", () => {
  const DEE = "33333333-0000-4000-8000-000000000004";
  const EVE = "44444444-0000-4000-8000-000000000005";
  const today = new Date().toISOString().slice(0, 10);
  const server = async <T,>(expression: string) => (await as<{ r: T }>("service_role", null, `select ${expression} as r`))[0]!.r;
  const plan = (cadence: "daily" | "weekly") => {
    const { startsOn, gameId, level, xp } = planChallenge(cadence, today);
    return server<{ id: string; gameId: string }>(`ensure_challenge('${cadence}', '${startsOn}', '${gameId}', ${level}, floor(random() * 1000)::bigint, ${xp})`);
  };
  const begin = (user: string, id: string) => server<{ id: string; seed: number } | null>(`start_challenge('${user}', '${id}', 1, 600)`);
  const finish = (user: string, id: string, points: number) =>
    server<{ xp: number; challengeXp: number } | null>(`finish_round('${user}', '${id}', ${points}, ${points}, 1, 5000, null, 10, '{}')`);

  beforeAll(() => db.query(`insert into auth.users values ('${DEE}'), ('${EVE}')`));
  afterAll(async () => {
    await db.query(`delete from auth.users where id in ('${DEE}', '${EVE}')`);
    await db.query("delete from challenges");
  });

  it("keeps the achievement list in step with the code", async () => {
    const { rows } = await db.query("select id, name, description, xp_reward as xp from achievements order by sort_order");
    expect(rows).toEqual(achievements.map(({ id, name, description, xp }) => ({ id, name, description, xp })));
  });

  it("makes one challenge a day, whoever asks and whatever they ask for", async () => {
    const [first, second] = [await plan("daily"), await plan("daily")];
    expect(second).toEqual(first);
    const other = await server<{ id: string }>(`ensure_challenge('daily', '${today}', 'sudoku', 8, 1, 999)`);
    expect(other.id).toBe(first.id);
  });

  it("gives everyone the same puzzle and exactly one try", async () => {
    const { id } = await plan("daily");
    const [dee, eve] = [await begin(DEE, id), await begin(EVE, id)];
    expect(dee!.seed).toBe(eve!.seed);
    expect(await begin(DEE, id)).toBeNull();
    expect(await finish(DEE, dee!.id, 500)).toMatchObject({ challengeXp: 25, xp: 35 });
    expect(await begin(DEE, id)).toBeNull();
    expect(await finish(EVE, eve!.id, 0)).toMatchObject({ challengeXp: 0 });

    const board = await as("anon", null, `select place, username, points from get_challenge_board('${id}')`);
    expect(board).toHaveLength(1);
    const mine = await as<{ r: object }>("authenticated", EVE, `select get_my_attempts(array['${id}']::uuid[]) as r`);
    expect(mine[0]!.r).toEqual({ [id]: 0 });
  });

  it("tells an abandoned try from one never made", async () => {
    const { id } = await plan("weekly");
    await begin(DEE, id);
    const attempts = async (user: string) =>
      (await as<{ r: object }>("authenticated", user, `select get_my_attempts(array['${id}']::uuid[]) as r`))[0]!.r;
    expect(await attempts(DEE)).toEqual({ [id]: null });
    expect(await attempts(EVE)).toEqual({});
  });

  it("refuses yesterday's challenge", async () => {
    const old = await server<{ id: string }>(`ensure_challenge('daily', '${today}'::date - 1, 'sudoku', 3, 1, 25)`);
    expect(await begin(EVE, old.id)).toBeNull();
  });

  it("pays for an achievement once", async () => {
    const award = () => server<{ unlocked: string[]; xp: number }>(`award_achievements('${DEE}', array['flawless', 'first-round', 'unknown'])`);
    const first = await award();
    expect(first.unlocked).toEqual(["first-round", "flawless"]);
    const again = await award();
    expect(again).toEqual({ unlocked: [], xp: first.xp });
  });

  it("counts facts, leaving out rounds that scored nothing", async () => {
    expect(await server(`get_player_facts('${DEE}')`)).toEqual({
      rounds: 1, games: 1, flawless: 1, bestScore: 500, fastestReaction: null, longestStreak: 1, dailies: 1, weeklies: 0,
    });
    expect(await server(`get_player_facts('${EVE}')`)).toMatchObject({ rounds: 0, games: 0, bestScore: 0, dailies: 0 });
  });

  it("groups performance by day, week and month, for the caller only", async () => {
    await db.query(`insert into performance_history values
      ('${DEE}', 'sudoku', '2026-03-02', 1, 100, 1, 1000, null), ('${DEE}', 'sudoku', '2026-03-08', 3, 300, 1.5, 3000, 250),
      ('${DEE}', 'sudoku', '2026-03-09', 1, 50, 0, 1000, 240), ('${EVE}', 'sudoku', '2026-03-02', 9, 999, 9, 9000, 100)`);
    const report = async (unit: string) =>
      (await as<{ r: Record<string, unknown>[] }>("authenticated", DEE, `select get_performance('${unit}', '2026-03-01') as r`))[0]!.r
        .filter((r) => String(r.start) < "2026-04" && r.game === "sudoku");
    expect(await report("day")).toHaveLength(3);
    expect(await report("week")).toMatchObject([{ start: "2026-03-02", rounds: 4, best: 300, accuracySum: 2.5 }, { start: "2026-03-09" }]);
    expect(await report("month")).toMatchObject([{ start: "2026-03-01", rounds: 5, reactionMs: 240 }]);
  });
});

describe("adaptive difficulty and stored puzzles", () => {
  const FAY = "55555555-0000-4000-8000-000000000006";
  const server = async <T,>(sql: string) => (await as<{ r: T }>("service_role", null, `select ${sql} as r`))[0]!.r;
  const start = (level: number, puzzles = "'{}'") =>
    server<{ id: string; content: unknown[] | null }>(`start_round('${FAY}', 'logic-detective', ${level}, 7, 1, 600, ${puzzles})`);
  beforeAll(() => db.query(`insert into auth.users values ('${FAY}')`));
  afterAll(() => db.query(`delete from auth.users where id = '${FAY}'; `));

  it("returns recent practice rounds, newest first, ten at most", async () => {
    for (let i = 1; i <= 12; i++) {
      const { id } = await start(i % 2 ? 2 : 3);
      await server(`finish_round('${FAY}', '${id}', ${i}, ${i}, 0.5, 1000, null, 0, '{}')`);
      await db.query(`update game_scores set created_at = now() + interval '${i} seconds' where session_id = '${id}'`);
    }
    await db.query(`update game_sessions set mode = 'challenge' where id = (select session_id from game_scores where user_id = '${FAY}' and score = 12)`);
    const [{ r }] = (await as<{ r: Record<string, { score: number; level: number }[]> }>("authenticated", FAY, "select get_recent_form() as r")) as [{ r: Record<string, { score: number; level: number }[]> }];
    const form = r["logic-detective"]!;
    expect(form.map((x) => x.score)).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    expect(form[0]).toEqual({ level: 2, score: 11, accuracy: 0.5 });
    expect((await as<{ r: object }>("authenticated", ASHA, "select get_recent_form() as r"))[0]!.r).not.toHaveProperty("logic-detective");
  });

  it("gives a player each stored puzzle once, only at its own level", async () => {
    await as("service_role", null, `insert into ai_puzzles (game_id, level, content, fingerprint, model) values
      ('logic-detective', 4, '{"n": 1}', 'a', 'm'), ('logic-detective', 4, '{"n": 2}', 'b', 'm'), ('logic-detective', 5, '{"n": 3}', 'c', 'm')`);
    const picked = await server<string[]>(`to_json(pick_puzzles('${FAY}', 'logic-detective', 4, 5))`);
    expect(picked).toHaveLength(2);
    const round = await start(4, `array['${picked.join("','")}']::uuid[]`);
    expect(round.content).toHaveLength(2);
    expect(await server<string[]>(`to_json(pick_puzzles('${FAY}', 'logic-detective', 4, 5))`)).toEqual([]);
    expect(await server<string[]>(`to_json(pick_puzzles('${ASHA}', 'logic-detective', 4, 5))`)).toHaveLength(2);
    // A puzzle for another level is ignored, not dealt.
    const [other] = await server<string[]>(`to_json(pick_puzzles('${FAY}', 'logic-detective', 5, 5))`);
    expect((await start(4, `array['${other}']::uuid[]`)).content).toBeNull();
  });

  it.each(["content from game_sessions", "* from ai_puzzles", "* from seen_puzzles", "* from round_notes", "* from ai_summaries"])(
    "keeps the browser from reading %s",
    async (what) => {
      await expect(as("authenticated", FAY, `select ${what}`)).rejects.toThrow(/permission denied/);
    },
  );
});

describe("functions", () => {
  type Row = { user_id: string; points: number; place: number };

  it("ranks one game by best round, and all games by the sum of bests", async () => {
    const one = await as<Row>("anon", null, "select * from get_leaderboard('memory-matrix')");
    expect(one.map((r) => [r.user_id, Number(r.points)])).toEqual([[BEN, 350], [ASHA, 300]]);
    const all = await as<Row>("anon", null, "select * from get_leaderboard()");
    expect(all.map((r) => [r.user_id, Number(r.points)])).toEqual([[ASHA, 400], [BEN, 350]]);
  });

  it("always includes the caller, and leaves out private profiles for others", async () => {
    expect(await as("authenticated", ASHA, "select * from get_leaderboard('memory-matrix', '-infinity', 1)")).toHaveLength(2);
    await as("authenticated", BEN, `update profiles set is_public = false where id = '${BEN}'`);
    expect(await as("anon", null, "select * from get_leaderboard('memory-matrix')")).toHaveLength(1);
    expect(await as("authenticated", BEN, "select * from get_leaderboard('memory-matrix')")).toHaveLength(2);
  });

  it("stops at the rate limit", async () => {
    const hit = async () => (await as<{ ok: boolean }>("service_role", null, "select take_rate_limit('t', 2, 86400) as ok"))[0]!.ok;
    expect([await hit(), await hit(), await hit()]).toEqual([true, true, false]);
  });
});
