import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.js";

export type Database = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  clinePooled?: ReturnType<typeof postgres>;
  clineUnpooled?: ReturnType<typeof postgres>;
};

/** Seconds. Idle pool connections are closed so a quiet process does not pin them. */
const POOL_IDLE_TIMEOUT_SECONDS = 20;
/** Seconds. Fail fast when Postgres is unreachable instead of stalling a request. */
const POOL_CONNECT_TIMEOUT_SECONDS = 10;

function connectionString(kind: "pooled" | "unpooled"): string {
  const pooled = process.env.DATABASE_URL;
  const direct = process.env.DATABASE_URL_UNPOOLED || pooled;
  const url = kind === "pooled" ? pooled : direct;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

function poolMax(envName: string, fallback: number): number {
  const raw = process.env[envName];
  if (raw == null || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) return fallback;
  return value;
}

function postgresOptions(max: number): Parameters<typeof postgres>[1] {
  return {
    max,
    prepare: false,
    idle_timeout: POOL_IDLE_TIMEOUT_SECONDS,
    connect_timeout: POOL_CONNECT_TIMEOUT_SECONDS,
  };
}

export function getDb(): Database {
  if (!globalForDb.clinePooled) {
    globalForDb.clinePooled = postgres(connectionString("pooled"), postgresOptions(poolMax("DB_POOL_MAX", 20)));
  }
  return drizzle(globalForDb.clinePooled, { schema });
}

/** Direct connection for migrations and long-lived Hocuspocus writes (Neon unpooled URL). */
export function getDbUnpooled(): Database {
  if (!globalForDb.clineUnpooled) {
    globalForDb.clineUnpooled = postgres(connectionString("unpooled"), postgresOptions(poolMax("DB_POOL_MAX_UNPOOLED", 2)));
  }
  return drizzle(globalForDb.clineUnpooled, { schema });
}

/**
 * Session advisory lock pinned to one pooled connection.
 * The callback must use the provided `db` (not `getDb()`): the connection is reserved,
 * so a nested checkout from the same pool can stall when every connection is busy.
 * The lock is not a transaction, so the callback may do further DB work on `db` without
 * sitting `idle in transaction` while it waits.
 */
export async function tryAdvisoryLock<T>(key: number, fn: (db: Database) => Promise<T>): Promise<{ acquired: true; value: T } | { acquired: false }> {
  getDb();
  const sql = globalForDb.clinePooled;
  if (!sql) throw new Error("DATABASE_URL is not set");
  const hold = await sql.reserve();
  const db = drizzle(hold as unknown as ReturnType<typeof postgres>, { schema });
  try {
    const rows = await hold<{ locked: boolean }[]>`select pg_try_advisory_lock(${key}) as locked`;
    if (!rows[0]?.locked) return { acquired: false };
    try {
      const value = await fn(db);
      return { acquired: true, value };
    } finally {
      await hold`select pg_advisory_unlock(${key})`;
    }
  } finally {
    hold.release();
  }
}

/** Drizzle + postgres.js usually returns an array. Some wrappers use `{ rows }`. */
export function asRows<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === "object" && "rows" in value && Array.isArray((value as { rows?: unknown }).rows)) {
    return (value as { rows: T[] }).rows;
  }
  return [];
}

export async function closeDb(): Promise<void> {
  try {
    const { flushUsageBuffer, stopUsageFlush } = await import("./queries/usage.js");
    await flushUsageBuffer();
    stopUsageFlush();
  } catch (error) {
    console.error("[usage] flush on close failed", error instanceof Error ? error.message : error);
  }
  await globalForDb.clinePooled?.end({ timeout: 5 });
  await globalForDb.clineUnpooled?.end({ timeout: 5 });
  globalForDb.clinePooled = undefined;
  globalForDb.clineUnpooled = undefined;
}
