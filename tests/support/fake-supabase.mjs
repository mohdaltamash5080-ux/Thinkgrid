/**
 * A stand-in for Supabase, so the browser tests need no Docker, keys or network.
 *
 * Real here: Postgres (PGlite) running the real migrations, Row Level Security,
 * signed tokens, PKCE, one-time links and refresh tokens. Imitated: the HTTP
 * layer, limited to the endpoints and filters this app uses, with paths and
 * error codes taken from the supabase/auth source. It is not a security
 * boundary and must never be deployed. Accounts live in memory.
 */
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign, verify } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { answerAsGemini } from "./fake-gemini.mjs";
import { broadcast, openSocket, setRealtime } from "./fake-realtime.mjs";
import { SUPABASE_STUB } from "./supabase-stub.mjs";

const PORT = Number(process.env.FAKE_SUPABASE_PORT ?? 54399);
const SECRET_KEY = "sb_secret_test";
const SELF = `http://localhost:${PORT}`;

const db = new PGlite();
await db.exec(SUPABASE_STUB);
const migrations = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));
for (const file of readdirSync(migrations).sort()) await db.exec(readFileSync(migrations + file, "utf8"));

const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const kid = "test-key";
const b64 = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

const users = new Map(); // email -> user
const links = new Map(); // emailed token -> { user, type, challenge }
const codes = new Map(); // one-time code -> { user, challenge }
const sessions = new Map(); // refresh token -> { user, id }
const renewed = new Map(); // used refresh token -> { reply, at }
const mail = []; // everything that would have been sent
const TOKEN_SECONDS = 3600;
let down = false;
let geminiMode = "good";

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    Object.assign(this, { status, code });
  }
}

const publicUser = (user) => ({
  id: user.id,
  aud: "authenticated",
  role: "authenticated",
  email: user.email,
  email_confirmed_at: user.confirmedAt,
  app_metadata: { provider: "email" },
  user_metadata: user.data,
  identities: [],
  created_at: user.createdAt,
});

function issueSession(user, id = randomUUID()) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "ES256", typ: "JWT", kid })}.${b64({
    iss: `${SELF}/auth/v1`, sub: user.id, aud: "authenticated", role: "authenticated",
    email: user.email, session_id: id, iat: now, exp: now + TOKEN_SECONDS, aal: "aal1", is_anonymous: false,
  })}`;
  const signature = sign("sha256", Buffer.from(body), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
  const refresh = randomBytes(12).toString("base64url");
  sessions.set(refresh, { user, id });
  return {
    access_token: `${body}.${signature}`, token_type: "bearer", expires_in: TOKEN_SECONDS,
    expires_at: now + TOKEN_SECONDS, refresh_token: refresh, user: publicUser(user),
  };
}

/** The claims in a valid, unexpired token whose session still exists. */
function claimsFrom(request) {
  const token = request.headers.authorization?.replace(/^Bearer /, "") ?? "";
  const [head, payload, signature] = token.split(".");
  if (!signature) return null;
  const good = verify("sha256", Buffer.from(`${head}.${payload}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"));
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  return good && claims.exp > Date.now() / 1000 ? claims : null;
}

function requireUser(request) {
  const claims = claimsFrom(request);
  const user = [...users.values()].find((u) => u.id === claims?.sub);
  if (!user) throw new HttpError(403, "bad_jwt", "invalid claim");
  if (![...sessions.values()].some((s) => s.id === claims.session_id)) {
    throw new HttpError(403, "session_not_found", "Session from session_id claim in JWT does not exist");
  }
  return { user, sessionId: claims.session_id };
}

async function createUser(email, password, data) {
  const user = { id: randomUUID(), email, password, data: data ?? {}, confirmedAt: null, createdAt: new Date().toISOString() };
  await db.query("insert into auth.users (id, raw_user_meta_data) values ($1, $2)", [user.id, user.data]);
  users.set(email, user);
  return user;
}

function sendLink(user, type, challenge, redirectTo) {
  const token = randomBytes(16).toString("hex");
  links.set(token, { user, type, challenge });
  mail.push({
    to: user.email,
    type,
    // The default Supabase template, then the any-device template from the README.
    link: `${SELF}/auth/v1/verify?token=${token}&type=${type}&redirect_to=${encodeURIComponent(redirectTo)}`,
    anyDeviceLink: `${new URL(redirectTo).origin}/auth/callback?token_hash=${token}&type=${type}`,
  });
}

function consumeLink(token, type) {
  const found = links.get(token);
  if (!found || found.type !== type) throw new HttpError(403, "otp_expired", "Email link is invalid or has expired");
  links.delete(token);
  found.user.confirmedAt ??= new Date().toISOString();
  return found;
}

function makeCode(user, challenge) {
  const code = randomUUID();
  codes.set(code, { user, challenge });
  return code;
}

const auth = {
  "GET /.well-known/jwks.json": () => ({ keys: [{ ...publicKey.export({ format: "jwk" }), kid, alg: "ES256", use: "sig", key_ops: ["verify"] }] }),

  "POST /signup": async ({ body, query }) => {
    let user = users.get(body.email);
    // An existing confirmed address gets a made-up user back, so the reply gives nothing away.
    if (user?.confirmedAt) return publicUser({ ...user, id: randomUUID(), confirmedAt: null, data: {} });
    user ??= await createUser(body.email, body.password, body.data);
    sendLink(user, "signup", body.code_challenge, query.get("redirect_to"));
    return publicUser(user);
  },

  "POST /token": ({ body, query }) => {
    switch (query.get("grant_type")) {
      case "password": {
        const user = users.get(body.email);
        if (!user || user.password !== body.password) throw new HttpError(400, "invalid_credentials", "Invalid login credentials");
        if (!user.confirmedAt) throw new HttpError(400, "email_not_confirmed", "Email not confirmed");
        return issueSession(user);
      }
      case "pkce": {
        const found = codes.get(body.auth_code);
        if (!found) throw new HttpError(404, "flow_state_not_found", "invalid flow state, no valid flow state found");
        if (createHash("sha256").update(body.code_verifier).digest("base64url") !== found.challenge) {
          throw new HttpError(400, "bad_code_verifier", "code challenge does not match previously saved code verifier");
        }
        codes.delete(body.auth_code);
        return issueSession(found.user);
      }
      default: {
        // Two requests may renew at the same moment. Supabase allows for that for ten seconds, by default.
        const again = renewed.get(body.refresh_token);
        if (again && Date.now() - again.at < 10_000 && sessions.has(again.reply.refresh_token)) return again.reply;
        const found = sessions.get(body.refresh_token);
        if (!found) throw new HttpError(400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
        sessions.delete(body.refresh_token);
        const reply = issueSession(found.user, found.id);
        renewed.set(body.refresh_token, { reply, at: Date.now() });
        return reply;
      }
    }
  },

  "GET /verify": ({ query }) => {
    const target = new URL(query.get("redirect_to"));
    try {
      const { user, challenge } = consumeLink(query.get("token"), query.get("type"));
      target.searchParams.set("code", makeCode(user, challenge));
    } catch (error) {
      target.searchParams.set("error", "access_denied");
      target.searchParams.set("error_code", error.code);
    }
    return { redirect: target.href };
  },

  "POST /verify": ({ body }) => issueSession(consumeLink(body.token_hash, body.type).user),

  "GET /authorize": async ({ query }) => {
    const email = "google-player@example.com";
    const user = users.get(email) ?? (await createUser(email, randomUUID(), { full_name: "Gita Google" }));
    user.confirmedAt ??= new Date().toISOString();
    const target = new URL(query.get("redirect_to"));
    target.searchParams.set("code", makeCode(user, query.get("code_challenge")));
    return { redirect: target.href };
  },

  "POST /recover": ({ body, query }) => {
    const user = users.get(body.email);
    if (user) sendLink(user, "recovery", body.code_challenge, query.get("redirect_to"));
    return {};
  },

  "GET /user": ({ request }) => publicUser(requireUser(request).user),

  "PUT /user": ({ request, body }) => {
    const { user } = requireUser(request);
    if (body.password === user.password) {
      throw new HttpError(422, "same_password", "New password should be different from the old password.");
    }
    if (body.password) user.password = body.password;
    return publicUser(user);
  },

  "POST /logout": ({ request, query }) => {
    const { user, sessionId } = requireUser(request);
    const scope = query.get("scope") ?? "global";
    for (const [token, session] of sessions) {
      if (session.user !== user) continue;
      const current = session.id === sessionId;
      if (scope === "global" || (scope === "local") === current) sessions.delete(token);
    }
    return null;
  },
};

const name = (value) => {
  if (!/^[a-z_]+$/.test(value)) throw new HttpError(400, "PGRST100", `Unsupported: ${value}`);
  return `"${value}"`;
};

const asRole = (role, claims, work) =>
  db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}; set local test.uid = '${claims?.sub ?? ""}';`);
    return work(tx);
  });

/** Runs as the role the token gives, as PostgREST does, so policies and grants apply for real. */
async function rest({ request, method, path, query, body }) {
  const claims = claimsFrom(request);
  const role = claims ? "authenticated" : request.headers.apikey === SECRET_KEY ? "service_role" : "anon";
  const params = [];
  let sql;

  if (path.startsWith("/rpc/")) {
    const args = Object.entries(body).map(([key, value]) => `${name(key)} => $${params.push(value)}`);
    const { rows } = await db.query("select proretset from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace", [path.slice(5)]);
    const call = `${name(path.slice(5))}(${args.join(", ")})`;
    sql = rows[0]?.proretset ? `select coalesce(json_agg(t), '[]') as result from ${call} t` : `select to_json(${call}) as result`;
  } else {
    if (method === "POST") {
      const rows = Array.isArray(body) ? body : [body];
      for (const row of rows) {
        const values = Object.values(row).map((value) => (typeof value === "object" && value !== null ? JSON.stringify(value) : value));
        // Only upserts that ignore repeats are used, which PostgREST turns into this.
        const text = `insert into ${name(path.slice(1))} (${Object.keys(row).map(name).join(", ")}) values (${values.map((_, i) => `$${i + 1}`).join(", ")}) on conflict do nothing`;
        await asRole(role, claims, (tx) => tx.query(text, values));
      }
      return null;
    }
    if (method !== "GET" && method !== "PATCH") throw new HttpError(405, "PGRST105", "Only reads, inserts and updates are supported here");
    const operators = { eq: "=", gte: ">=", lt: "<" };
    const changes = method === "PATCH" ? Object.entries(body).map(([key, value]) => `${name(key)} = $${params.push(value)}`) : [];
    const where = [];
    let tail = "";
    for (const [key, value] of query) {
      if (key === "select") continue;
      if (key === "order") {
        const [column, direction] = value.split(".");
        tail = ` order by ${name(column)} ${direction === "desc" ? "desc" : "asc"}${tail}`;
      } else if (key === "limit") {
        tail += ` limit ${Number(value)}`;
      } else {
        const [, operator, operand] = value.match(/^(\w+)\.(.*)$/);
        if (!operators[operator]) throw new HttpError(400, "PGRST100", `Unsupported filter: ${operator}`);
        where.push(`${name(key)} ${operators[operator]} $${params.push(operand)}`);
      }
    }
    const filter = where.length ? ` where ${where.join(" and ")}` : "";
    if (method === "PATCH") {
      await asRole(role, claims, (tx) => tx.query(`update ${name(path.slice(1))} set ${changes.join(", ")}${filter}`, params));
      return null;
    }
    const columns = query.get("select").split(",").map((column) => name(column.trim())).join(", ");
    sql = `select coalesce(json_agg(t), '[]') as result from (select ${columns} from ${name(path.slice(1))}${filter}${tail}) t`;
  }

  const result = await asRole(role, claims, async (tx) => (await tx.query(sql, params)).rows[0].result);

  if (request.headers.accept?.includes("vnd.pgrst.object")) {
    if (result.length !== 1) throw new HttpError(406, "PGRST116", "Cannot coerce the result to a single JSON object");
    return result[0];
  }
  return result;
}

/** Controls for the tests themselves. Nothing like these exists in Supabase. */
const controls = {
  "GET /health": () => ({ ok: true }),
  "GET /mail": ({ query }) => mail.filter((m) => m.to === query.get("to")),
  "POST /config": ({ body }) => {
    down = Boolean(body.down);
    setRealtime(body.realtime ?? true);
    geminiMode = body.gemini ?? "good";
    return null;
  },
  "POST /user": async ({ body }) => {
    const user = await createUser(body.email, body.password, { display_name: body.name });
    user.confirmedAt = new Date().toISOString();
    return { id: user.id };
  },
  "POST /sql": async ({ body }) => (await db.query(body.sql, body.params ?? [])).rows,
};

const server = createServer(async (request, response) => {
  const url = new URL(request.url, SELF);
  const reply = (status, value, headers = {}) => {
    response.writeHead(status, { "Content-Type": "application/json", ...headers });
    response.end(status === 204 || status === 201 || status === 303 ? undefined : JSON.stringify(value));
  };
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString();
    const context = { request, method: request.method, query: url.searchParams, body: raw ? JSON.parse(raw) : {} };
    const within = (prefix) => (url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : null);

    const control = within("/test");
    if (control !== null) return reply(200, await controls[`${request.method} ${control}`](context));
    if (url.pathname === "/v1beta/interactions") return reply(...answerAsGemini(geminiMode, request, context.body));
    if (down) return reply(503, { message: "unavailable" });

    if (url.pathname === "/realtime/v1/api/broadcast") {
      if (request.headers.apikey !== SECRET_KEY) throw new HttpError(401, "unauthorized", "Unauthorized");
      broadcast(context.body.messages);
      return reply(202, {});
    }

    const restPath = within("/rest/v1");
    if (restPath !== null) {
      const result = await rest({ ...context, path: restPath });
      if (result === null && request.method === "PATCH") return reply(204, null);
      return result === null && request.method === "POST" && !restPath.startsWith("/rpc/") ? reply(201, null) : reply(200, result);
    }

    const adminUser = within("/auth/v1/admin/users/");
    if (adminUser) {
      if (request.headers.apikey !== SECRET_KEY) throw new HttpError(403, "not_admin", "User not allowed");
      const found = [...users.values()].find((user) => user.id === adminUser);
      if (!found) throw new HttpError(404, "user_not_found", "User not found");
      // The client library looks a user up before it deletes them.
      if (request.method === "GET") return reply(200, publicUser(found));
      if (request.method !== "DELETE") throw new HttpError(405, "not_found", "Only GET and DELETE are supported here");
      await db.query("delete from auth.users where id = $1", [adminUser]);
      for (const [email, user] of users) if (user.id === adminUser) users.delete(email);
      for (const [token, session] of sessions) if (session.user.id === adminUser) sessions.delete(token);
      return reply(200, {});
    }

    const handler = auth[`${request.method} ${within("/auth/v1")}`];
    if (!handler) throw new HttpError(404, "not_found", `No stand-in for ${request.method} ${url.pathname}`);
    const result = await handler(context);
    if (result?.redirect) return reply(303, null, { Location: result.redirect });
    return reply(result === null ? 204 : 200, result);
  } catch (error) {
    if (!(error instanceof HttpError)) console.error(`${request.method} ${url.pathname}: ${error.message}`);
    const status = error.status ?? 400;
    return url.pathname.startsWith("/auth")
      ? reply(status, { code: status, error_code: error.code, msg: error.message })
      : reply(status, { code: error.code ?? "XX000", message: error.message, details: null, hint: null });
  }
});
server.on("upgrade", openSocket);
server.listen(PORT, "127.0.0.1", () => console.log(`Stand-in Supabase on ${SELF}`));
