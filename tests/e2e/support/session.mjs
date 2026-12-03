// Short-lived Playwright login: inserts one `sessions` row for an existing user and
// removes it again afterwards. No schema changes; only rows tagged DEVICE_LABEL are touched.
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const DEVICE_LABEL = "Playwright E2E";
export const SESSION_COOKIE = "cline_session";

/** Reads the repo-root .env without overriding variables that are already set. */
export function loadRootEnv() {
  const file = resolve(ROOT, ".env");
  if (!existsSync(file)) return;
  for (let line of readFileSync(file, "utf8").split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("export ")) line = line.slice(7).trim();
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (key === "NODE_ENV" || process.env[key] !== undefined) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    else {
      const hash = value.search(/(^|\s)#/);
      if (hash !== -1) value = value.slice(0, hash).trim();
    }
    process.env[key] = value;
  }
}

export function connect() {
  loadRootEnv();
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required for the Playwright session");
  return postgres(url, { max: 1, onnotice: () => undefined });
}

/** Creates a session for E2E_USER_EMAIL (or the oldest active admin) and returns the raw token. */
export async function createE2ESession({ hours = 6 } = {}) {
  const sql = connect();
  try {
    const email = process.env.E2E_USER_EMAIL;
    const [user] = email
      ? await sql`select id, email, name, role from users where email = ${email} and status = 'active' limit 1`
      : await sql`select id, email, name, role from users where role = 'admin' and status = 'active' order by created_at asc limit 1`;
    if (!user) throw new Error(email ? `No active user ${email}` : "No active admin user; run pnpm db:seed first");
    const token = `e2e_${randomBytes(32).toString("base64url")}`;
    const hash = createHash("sha256").update(token).digest("hex");
    const [row] = await sql`
      insert into sessions (user_id, token_hash, expires_at, user_agent, ip, device_label, last_active_at)
      values (${user.id}, ${hash}, now() + make_interval(hours => ${hours}), 'playwright-e2e', '127.0.0.1', ${DEVICE_LABEL}, now())
      returning id`;
    return { token, sessionId: row.id, user };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Deletes every Playwright session row (and only those). */
export async function deleteE2ESessions() {
  const sql = connect();
  try {
    const rows = await sql`delete from sessions where device_label = ${DEVICE_LABEL} and user_agent = 'playwright-e2e' returning id`;
    return rows.length;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export function storageStateFor(token, baseURL) {
  const { hostname } = new URL(baseURL);
  return {
    cookies: [{ name: SESSION_COOKIE, value: token, domain: hostname, path: "/", expires: Math.floor(Date.now() / 1000) + 6 * 3600, httpOnly: true, secure: false, sameSite: "Lax" }],
    origins: [],
  };
}
