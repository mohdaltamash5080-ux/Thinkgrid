import { readdirSync, readFileSync } from "node:fs";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { migrate } from "../../scripts/migrate.mjs";
import { SUPABASE_STUB } from "../support/supabase-stub.mjs";

const files = readdirSync("supabase/migrations").sort();
const LIVE = "20261228000000_multiplayer.sql";
const USER = "00000001-0000-4000-8000-000000000000";

async function databaseWith(names: readonly string[]) {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  for (const name of names) await db.exec(readFileSync(`supabase/migrations/${name}`, "utf8"));
  return db;
}
const run = (db: PGlite) =>
  db.transaction((tx: Transaction) =>
    migrate({
      query: async (text: string, params: unknown[] = []) => (await tx.query<Record<string, unknown>>(text, params)).rows,
      exec: (text: string) => tx.exec(text),
    }),
  );

describe("updating the live database", () => {
  it("adds only what is missing to one that was set up by hand, and keeps its players and scores", async () => {
    const db = await databaseWith(files.filter((name) => name < LIVE));
    await db.exec(`insert into auth.users (id) values ('${USER}')`);
    await db.query("update profiles set display_name = 'Asha' where id = $1", [USER]);
    expect(await run(db)).toEqual(files.filter((name) => name >= LIVE));
    expect((await db.query("select display_name from profiles")).rows).toEqual([{ display_name: "Asha" }]);
    expect(await run(db)).toEqual([]);
  });

  it("sets up an empty one from the start", async () => {
    const db = await databaseWith([]);
    expect(await run(db)).toEqual(files);
  });

  it("recognises one that already has everything", async () => {
    const db = await databaseWith(files);
    expect(await run(db)).toEqual([]);
  });

  it("stops, changing nothing, when it can't tell where to start", async () => {
    const db = await databaseWith(files.slice(0, 2));
    await expect(run(db)).rejects.toThrow("only partly set up");
    expect((await db.query("select to_regclass('releases.applied_migrations') as t")).rows).toEqual([{ t: null }]);
  });
});
