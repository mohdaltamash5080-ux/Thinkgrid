/**
 * Applies new files from supabase/migrations to the live database, as the last
 * step of a production build on Vercel. Everything runs in one transaction, so
 * a failure changes nothing and stops the release. Never prints the address.
 */
import { readdirSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const FOLDER = new URL("../supabase/migrations/", import.meta.url);

/** What shows that each point was reached by hand, before this script kept a record. */
const LANDMARKS = [
  ["20261229000000_hardening.sql", "to_regclass('public.player_bests')"],
  ["20261228000000_multiplayer.sql", "to_regprocedure('public.sync_room(uuid, text)')"],
  ["20261227000000_adaptive_and_ai.sql", "to_regclass('public.ai_puzzles')"],
];

/** `db` needs `query(text, params)` returning rows, and `exec(text)`, both inside one transaction. */
export async function migrate(db) {
  const files = readdirSync(FOLDER).filter((name) => name.endsWith(".sql")).sort();
  // Two builds at once take turns.
  await db.query("select pg_advisory_xact_lock(727274)");

  const [{ recorded, started }] = await db.query(
    "select to_regclass('releases.applied_migrations') is not null as recorded, to_regclass('public.games') is not null as started",
  );
  if (!recorded) {
    let done = [];
    if (started) {
      for (const [name, landmark] of LANDMARKS) {
        const [{ found }] = await db.query(`select ${landmark} is not null as found`);
        if (!found) continue;
        done = files.filter((file) => file <= name);
        break;
      }
      if (done.length === 0) throw new Error("The tables are only partly set up. Run the missing files from supabase/migrations by hand.");
    }
    await db.exec(`create schema releases;
      create table releases.applied_migrations (name text primary key, applied_at timestamptz not null default now());
      revoke all on releases.applied_migrations from public, anon, authenticated;`);
    for (const name of done) await db.query("insert into releases.applied_migrations (name) values ($1)", [name]);
  }

  const applied = new Set((await db.query("select name from releases.applied_migrations")).map((row) => row.name));
  const fresh = files.filter((name) => !applied.has(name));
  for (const name of fresh) {
    await db.exec(readFileSync(new URL(name, FOLDER), "utf8"));
    await db.query("insert into releases.applied_migrations (name) values ($1)", [name]);
  }
  // Tells the API about new functions straight away.
  if (fresh.length > 0) await db.query("select pg_notify('pgrst', 'reload schema')");
  return fresh;
}

async function main() {
  const address = process.env.POSTGRES_URL_NON_POOLING;
  // Previews share the live database, so they must never change it.
  if (process.env.VERCEL_ENV !== "production" || !address) return console.log("Database: not a production build with a database, so nothing to do.");

  const { default: postgres } = await import("postgres");
  const sql = postgres(address, { ssl: "require", max: 1, connect_timeout: 20, onnotice: () => {} });
  try {
    const fresh = await sql.begin((tx) =>
      migrate({ query: (text, params = []) => tx.unsafe(text, params), exec: (text) => tx.unsafe(text) }),
    );
    console.log(fresh.length ? `Database: applied ${fresh.join(", ")}.` : "Database: already up to date.");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`Database update failed, and nothing was changed: ${error.message}`);
    process.exit(1);
  });
}
