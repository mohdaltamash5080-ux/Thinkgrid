import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, beforeAll, describe, expect, it } from "vitest";
import { SUPABASE_STUB } from "../support/supabase-stub.mjs";

/** Rooms, matches and ratings, on the real migrations. Time is moved by editing timestamps. */

const id = (n: number) => `0000000${n}-0000-4000-8000-000000000000`;
const [ASHA, BEN, CARA, DEV] = [id(1), id(2), id(3), id(4)] as const;
const ROOM = "ABC234";
let db: PGlite;

async function as<T>(role: string, uid: string | null, sql: string) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}; set local test.uid = '${uid ?? ""}';`);
    return (await tx.query<T>(sql)).rows;
  });
}
const call = async <T = unknown>(expression: string) => (await as<{ r: T }>("service_role", null, `select ${expression} as r`))[0]!.r;

interface Player { username: string; isYou: boolean; score: number; answered: number; result: string | null; done: boolean; ratingBefore: number | null; ratingAfter: number | null }
interface State { isHost: boolean; members: { isYou: boolean; isHost: boolean; online: boolean }[]; match: { id: string; status: string; players: Player[] } | null }

const create = (user = ASHA, code = ROOM, open = true, max = 4) => call<boolean>(`create_room('${user}', '${code}', 'stroop', 3, ${open}, ${max})`);
const join = (user: string, code = ROOM) => call<string>(`join_room('${user}', '${code}')`);
const sync = (user: string, code = ROOM) => call<State | null>(`sync_room('${user}', '${code}')`);
const start = (user = ASHA) => call<string>(`start_match('${user}', '${ROOM}', 'stroop', 3, 7, 1, 60, 5)`);
const session = async (user: string) => (await db.query<{ session_id: string }>("select session_id from match_players where user_id = $1", [user])).rows[0]!.session_id;
const finish = async (user: string, points: number) =>
  call(`finish_round('${user}', '${await session(user)}', ${points}, ${points}, 0.5, 1000, null, 5, '{}')`);
const away = (user: string, seconds: number) => db.query(`update room_members set last_seen_at = now() - interval '${seconds} seconds' where user_id = $1`, [user]);
const you = (state: State | null) => state!.match!.players.find((p) => p.isYou)!;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  for (const file of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
});
beforeEach(async () => {
  await db.exec(`delete from auth.users; delete from multiplayer_matches; delete from multiplayer_rooms;
    insert into auth.users (id) values ('${ASHA}'), ('${BEN}'), ('${CARA}'), ('${DEV}');`);
});

describe("rooms", () => {
  it("creates, joins and fills up", async () => {
    expect(await create(ASHA, ROOM, true, 2)).toBe(true);
    expect(await create(BEN, ROOM)).toBe(false);
    expect(await join(BEN)).toBe("joined");
    expect(await join(BEN)).toBe("joined");
    expect(await join(CARA)).toBe("full");
    expect(await join(CARA, "ZZZ999")).toBe("missing");
    const state = await sync(BEN);
    expect(state!.isHost).toBe(false);
    expect(state!.members).toHaveLength(2);
    expect(await sync(CARA)).toBeNull();
  });

  it("keeps a player in one room at a time, and closes a room when the last one leaves", async () => {
    await create();
    await create(BEN, "XYZ567");
    await join(ASHA, "XYZ567");
    expect(await join(CARA)).toBe("missing");
    expect(await sync(ASHA)).toBeNull();
    // The code is free again.
    expect(await create(CARA)).toBe(true);
  });

  it("hands the room over when the host is gone", async () => {
    await create();
    await join(BEN);
    await away(ASHA, 45);
    expect((await sync(BEN))!.isHost).toBe(true);
    expect((await sync(ASHA))!.isHost).toBe(false);
  });

  it("lets only the host change the game or start, and needs two people", async () => {
    await create();
    expect(await start()).toBe("alone");
    await join(BEN);
    expect(await start(BEN)).toBe("not_host");
    expect(await call(`change_room('${BEN}', '${ROOM}', 'stroop', 5)`)).toBe(false);
    expect(await call(`change_room('${ASHA}', '${ROOM}', 'stroop', 5)`)).toBe(true);
    // The server prepared level 3, so it must look again.
    expect(await start()).toBe("busy");
    await call(`change_room('${ASHA}', '${ROOM}', 'stroop', 3)`);
    expect(await start()).toBe("started");
    expect(await start()).toBe("busy");
    expect(await call(`change_room('${ASHA}', '${ROOM}', 'stroop', 5)`)).toBe(false);
  });

  it("lists public rooms and invitations, and never says who exists", async () => {
    await create();
    await create(BEN, "XYZ567", false);
    const open = async (user: string) => (await call<{ open: { code: string }[] }>(`get_lobby('${user}')`)).open.map((r) => r.code);
    expect(await open(CARA)).toEqual([ROOM]);
    expect(await open(ASHA)).toEqual([]);
    await call(`invite_player('${BEN}', 'XYZ567', 'PLAYER_000000000000')`);
    await db.query("update profiles set username = 'cara_x' where id = $1", [CARA]);
    await call(`invite_player('${BEN}', 'XYZ567', 'Cara_X')`);
    await call(`invite_player('${ASHA}', 'XYZ567', 'cara_x')`); // not in that room
    const invitations = async () => (await call<{ invitations: { code: string }[] }>(`get_lobby('${CARA}')`)).invitations;
    expect((await invitations()).map((i) => i.code)).toEqual(["XYZ567"]);
    await call(`decline_invitation('${CARA}', 'XYZ567')`);
    expect(await invitations()).toEqual([]);
  });

  it("sweeps rooms that everyone abandoned", async () => {
    await create();
    await away(ASHA, 400);
    await call(`get_lobby('${BEN}')`);
    expect(await join(BEN)).toBe("missing");
  });
});

describe("matches", () => {
  const begin = async (open = true, players: readonly string[] = [BEN]) => {
    await create(ASHA, ROOM, open);
    for (const player of players) await join(player);
    expect(await start()).toBe("started");
    // Past the countdown.
    await db.exec("update multiplayer_matches set starts_at = now() - interval '5 seconds'");
  };
  const matchId = async () => (await sync(ASHA))!.match!.id;

  it("deals everyone the same seed", async () => {
    await begin(true, [BEN, CARA]);
    const { rows } = await db.query<{ seed: number; mode: string }>("select distinct seed::int, mode from game_sessions");
    expect(rows).toEqual([{ seed: 7, mode: "match" }]);
  });

  it("waits for everyone, then moves both ratings by the same amount", async () => {
    await begin();
    await finish(ASHA, 400);
    expect(you(await sync(ASHA))).toMatchObject({ done: true, result: null });
    await finish(BEN, 300);
    expect(you(await sync(BEN))).toMatchObject({ result: "loss", score: 300, ratingBefore: 1200, ratingAfter: 1184 });
    expect(you(await sync(ASHA))).toMatchObject({ result: "win", score: 400, ratingAfter: 1216 });
    // Settled once, however often anyone looks.
    const { rows } = await db.query("select rating, wins, losses from player_rankings order by rating");
    expect(rows).toEqual([{ rating: 1184, wins: 0, losses: 1 }, { rating: 1216, wins: 1, losses: 0 }]);
    // And the room is ready for another.
    expect(await start()).toBe("started");
  });

  it("rewards an upset more than an expected win", async () => {
    await db.exec(`insert into player_rankings (user_id, game_id, rating) values ('${ASHA}', 'stroop', 1600), ('${BEN}', 'stroop', 1200)`);
    await begin();
    await finish(ASHA, 100);
    await finish(BEN, 200);
    expect(you(await sync(BEN)).ratingAfter).toBe(1229);
    expect(you(await sync(ASHA)).ratingAfter).toBe(1571);
  });

  it("calls equal scores a draw, and leaves private matches unrated", async () => {
    await begin(false);
    await finish(ASHA, 250);
    await finish(BEN, 250);
    expect(you(await sync(ASHA))).toMatchObject({ result: "draw", ratingAfter: null });
    expect((await db.query("select 1 from player_rankings")).rows).toHaveLength(0);
  });

  it("averages over pairs with more players", async () => {
    await begin(true, [BEN, CARA, DEV]);
    for (const [i, player] of [ASHA, BEN, CARA, DEV].entries()) await finish(player, 400 - i * 100);
    const state = await sync(ASHA);
    expect(state!.match!.players.map((p) => p.ratingAfter! - 1200)).toEqual([16, 5, -5, -16]);
    expect(state!.match!.players.map((p) => p.result)).toEqual(["win", "loss", "loss", "loss"]);
  });

  it("forgives a short drop, and forfeits a long one", async () => {
    await begin();
    await finish(ASHA, 50);
    await away(BEN, 20);
    expect((await sync(ASHA))!.match!.status).toBe("live");
    await sync(BEN);
    await away(BEN, 31);
    const state = await sync(ASHA);
    expect(state!.match!.status).toBe("finished");
    expect(you(state)).toMatchObject({ result: "win", ratingAfter: 1216 });
    // Too late to send a score now.
    expect(await finish(BEN, 999)).toBeNull();
    expect(you(await sync(BEN))).toMatchObject({ result: "forfeit", ratingAfter: 1184 });
  });

  it("keeps the score of someone who finished and then closed the page", async () => {
    await begin();
    await finish(BEN, 300);
    await away(BEN, 60);
    await finish(ASHA, 100);
    expect(you(await sync(ASHA)).result).toBe("loss");
  });

  it("forfeits on leaving, on a refused round, and when time runs out", async () => {
    await begin(true, [BEN, CARA, DEV]);
    await call(`leave_room('${BEN}', '${ROOM}')`);
    await call(`reject_round('${CARA}', '${await session(CARA)}')`);
    await finish(ASHA, 10);
    expect((await sync(ASHA))!.match!.status).toBe("live");
    await db.exec("update multiplayer_matches set ends_at = now() - interval '21 seconds', starts_at = now() - interval '80 seconds'");
    await sync(DEV);
    const state = await sync(ASHA);
    expect(state!.match!.players.map((p) => p.result)).toEqual(["win", "forfeit", "forfeit", "forfeit"]);
  });

  it("changes no ratings when everyone goes", async () => {
    await begin();
    await away(ASHA, 200);
    await away(BEN, 200);
    await call(`get_lobby('${CARA}')`);
    const { rows } = await db.query("select status from multiplayer_matches");
    expect(rows).toEqual([{ status: "abandoned" }]);
    expect((await db.query("select 1 from player_rankings")).rows).toHaveLength(0);
    expect((await call<{ history: unknown[] }>(`get_lobby('${ASHA}')`)).history).toEqual([]);
  });

  it("takes progress in order, once", async () => {
    await begin();
    const match = await matchId();
    const report = (from: number, count: number, score: number) => call<boolean>(`report_progress('${BEN}', '${match}', ${from}, ${count}, '{}', ${score})`);
    expect(await report(0, 1, 20)).toBe(true);
    expect(await report(0, 1, 90)).toBe(false);
    expect(await report(1, 1, 90)).toBe(false);
    expect(await report(1, 3, 60)).toBe(true);
    expect((await sync(ASHA))!.match!.players.find((p) => !p.isYou)).toMatchObject({ score: 60, answered: 3 });
  });

  it("shows up in history and on the ladder", async () => {
    await begin();
    await finish(ASHA, 400);
    await finish(BEN, 300);
    await sync(ASHA);
    const { history, ratings } = await call<{ history: object[]; ratings: object[] }>(`get_lobby('${ASHA}')`);
    expect(history).toMatchObject([{ result: "win", score: 400, change: 16, others: [{ score: 300 }] }]);
    expect(ratings).toEqual([{ gameId: "stroop", rating: 1216, wins: 1, losses: 0, draws: 0 }]);
    const ladder = await as<{ points: number }>("anon", null, "select * from get_ladder('stroop')");
    expect(ladder.map((r) => Number(r.points))).toEqual([1216, 1184]);
    await db.query("update profiles set is_public = false where id = $1", [ASHA]);
    expect(await as("anon", null, "select * from get_ladder()")).toHaveLength(1);
  });

  it("survives a player deleting their account mid-match", async () => {
    await begin();
    await db.query("delete from auth.users where id = $1", [BEN]);
    await finish(ASHA, 100);
    expect(you(await sync(ASHA))).toMatchObject({ result: "win", ratingAfter: 1200 });
  });
});

describe("access", () => {
  it.each([
    "sync_room(null, 'x')", "join_room(null, 'x')", "leave_room(null, 'x')", "get_lobby(null)", "create_room(null, 'x', 'x', 1, true, 2)",
    "change_room(null, 'x', 'x', 1)", "start_match(null, 'x', 'x', 1, 1, 1, 1, 1)", "report_progress(null, null, 0, 1, '{}', 999)",
    "invite_player(null, 'x', 'x')", "decline_invitation(null, 'x')", "private.settle_match(null)",
  ])("keeps the browser away from %s", async (expression) => {
    for (const role of ["anon", "authenticated"]) {
      await expect(as(role, ASHA, `select ${expression}`)).rejects.toThrow(/permission denied/);
    }
  });

  it("hides the ratings of private profiles from other players", async () => {
    await db.exec(`insert into player_rankings (user_id, game_id, rating) values ('${ASHA}', 'stroop', 1300), ('${BEN}', 'stroop', 1100);
      update profiles set is_public = false where id = '${ASHA}';`);
    const seen = async (user: string) => (await as<{ rating: number }>("authenticated", user, "select rating from player_rankings order by rating")).map((r) => r.rating);
    expect(await seen(BEN)).toEqual([1100]);
    expect(await seen(ASHA)).toEqual([1100, 1300]);
  });

  it("never shows an opponent's answers or the seed", async () => {
    await expect(as("authenticated", ASHA, "select progress from match_players")).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", ASHA, "select seed from multiplayer_matches")).rejects.toThrow(/permission denied/);
    expect(await as("authenticated", ASHA, "select live_score, result from match_players")).toEqual([]);
  });
});
