import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.js";

export type Database = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  clinePooled?: ReturnType<typeof postgres>;
  clineUnpooled?: ReturnType<typeof postgres>;
};

/** Checked-out connections that failed ROLLBACK and must not return to the pool dirty. */
const dirtyReservations = new WeakSet<object>();
const preparedReservations = new WeakSet<object>();

export const POOL_DEFAULTS = {
  poolMax: 20,
  poolMaxUnpooled: 2,
  idleTimeoutSeconds: 20,
  connectTimeoutSeconds: 10,
  maxLifetimeSeconds: 1800,
  statementTimeoutMs: 30_000,
  idleInTxTimeoutMs: 60_000,
  reserveTimeoutMs: 10_000,
} as const;

export type PoolEnv = Record<string, string | undefined>;

export type PoolOptions = {
  poolMax: number;
  poolMaxUnpooled: number;
  idleTimeoutSeconds: number;
  connectTimeoutSeconds: number;
  maxLifetimeSeconds: number;
  statementTimeoutMs: number;
  idleInTxTimeoutMs: number;
  reserveTimeoutMs: number;
};

export type PostgresClientOptions = {
  max: number;
  prepare: false;
  idle_timeout: number;
  connect_timeout: number;
  max_lifetime: number;
  connection: {
    application_name: string;
    statement_timeout?: number;
    idle_in_transaction_session_timeout: number;
  };
};

/**
 * postgres.js `sql.reserve()` returns a query function with `unsafe` and `release`,
 * but not `.options` or `.begin`. Drizzle's postgres-js driver reads
 * `client.options.parsers` while constructing a database, and `db.transaction()`
 * calls `client.begin()`.
 */
export type ReservedSql = {
  (strings: TemplateStringsArray, ...values: readonly unknown[]): Promise<unknown>;
  unsafe: (query: string, parameters?: readonly unknown[], queryOptions?: Record<string, unknown>) => Promise<unknown>;
  release: () => void;
  options?: {
    parsers: Record<string, unknown>;
    serializers: Record<string, unknown>;
  };
  begin?: (optionsOrFn: unknown, fn?: unknown) => Promise<unknown>;
  savepoint?: (nameOrFn: unknown, fn?: unknown) => Promise<unknown>;
};

export type ReservableSql = {
  options: {
    parsers: Record<string, unknown>;
    serializers: Record<string, unknown>;
  };
  reserve: () => Promise<ReservedSql>;
};

export type AdvisoryLockOptions = {
  timeoutMs?: number;
  openDatabase?: (hold: ReservedSql) => Database;
};

/** Thrown when `sql.reserve()` does not get a connection in time. A late connection is released. */
export class ReserveTimeoutError extends Error {
  readonly timeoutMs: number;
  constructor(timeoutMs: number) {
    super(`timed out reserving a postgres connection after ${timeoutMs}ms`);
    this.name = "ReserveTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

function positiveInt(raw: string | undefined, fallback: number): number {
  if (typeof raw !== "string" || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) return fallback;
  return value;
}

/** Pool sizes and timeouts. Empty or invalid values use the defaults, same rule as `DB_POOL_MAX`. */
export function resolvePoolOptions(env: PoolEnv = process.env): PoolOptions {
  return {
    poolMax: positiveInt(env.DB_POOL_MAX, POOL_DEFAULTS.poolMax),
    poolMaxUnpooled: positiveInt(env.DB_POOL_MAX_UNPOOLED, POOL_DEFAULTS.poolMaxUnpooled),
    idleTimeoutSeconds: positiveInt(env.DB_IDLE_TIMEOUT_SECONDS, POOL_DEFAULTS.idleTimeoutSeconds),
    connectTimeoutSeconds: positiveInt(env.DB_CONNECT_TIMEOUT_SECONDS, POOL_DEFAULTS.connectTimeoutSeconds),
    maxLifetimeSeconds: positiveInt(env.DB_MAX_LIFETIME_SECONDS, POOL_DEFAULTS.maxLifetimeSeconds),
    statementTimeoutMs: positiveInt(env.DB_STATEMENT_TIMEOUT_MS, POOL_DEFAULTS.statementTimeoutMs),
    idleInTxTimeoutMs: positiveInt(env.DB_IDLE_IN_TX_TIMEOUT_MS, POOL_DEFAULTS.idleInTxTimeoutMs),
    reserveTimeoutMs: positiveInt(env.DB_RESERVE_TIMEOUT_MS, POOL_DEFAULTS.reserveTimeoutMs),
  };
}

/**
 * postgres.js client options. `statement_timeout` is only set for the pooled client.
 * Migrations (`migrate.ts`) and Hocuspocus (`getDbUnpooled`) run statements that can exceed it.
 */
export function buildPostgresOptions(max: number, mode: "pooled" | "unpooled", pool: PoolOptions): PostgresClientOptions {
  const connection: PostgresClientOptions["connection"] = {
    application_name: mode === "pooled" ? "cline" : "cline-unpooled",
    idle_in_transaction_session_timeout: pool.idleInTxTimeoutMs,
  };
  if (mode === "pooled") connection.statement_timeout = pool.statementTimeoutMs;
  return {
    max,
    prepare: false,
    idle_timeout: pool.idleTimeoutSeconds,
    connect_timeout: pool.connectTimeoutSeconds,
    max_lifetime: pool.maxLifetimeSeconds,
    connection,
  };
}

function connectionString(kind: "pooled" | "unpooled"): string {
  const pooled = process.env.DATABASE_URL;
  const direct = process.env.DATABASE_URL_UNPOOLED || pooled;
  const url = kind === "pooled" ? pooled : direct;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function getDb(): Database {
  if (!globalForDb.clinePooled) {
    const pool = resolvePoolOptions(process.env);
    globalForDb.clinePooled = postgres(connectionString("pooled"), buildPostgresOptions(pool.poolMax, "pooled", pool));
  }
  return drizzle(globalForDb.clinePooled, { schema });
}

/** Pooled `select 1` for `/api/health`. Does not open a reserved connection. */
export async function pingDb(): Promise<void> {
  await getDb().execute(sql`select 1`);
}

/** Direct pool for Hocuspocus snapshot writes. Omits statement_timeout so a large write is not cancelled at 30s. */
export function getDbUnpooled(): Database {
  if (!globalForDb.clineUnpooled) {
    const pool = resolvePoolOptions(process.env);
    globalForDb.clineUnpooled = postgres(connectionString("unpooled"), buildPostgresOptions(pool.poolMaxUnpooled, "unpooled", pool));
  }
  return drizzle(globalForDb.clineUnpooled, { schema });
}

function pooledSql(): ReservableSql {
  getDb();
  const sql = globalForDb.clinePooled;
  if (!sql) throw new Error("DATABASE_URL is not set");
  return sql as unknown as ReservableSql;
}

/**
 * Give drizzle a reserved connection it can construct and run transactions on.
 * Lock/unlock stay on the raw reserved sql. `begin` runs on that same connection
 * so the callback does not check out a second pool slot.
 */
export function prepareReservedClient(parent: ReservableSql, hold: ReservedSql): void {
  if (!parent.options?.parsers || !parent.options.serializers) {
    throw new Error("postgres client is missing options; cannot open a reserved drizzle session");
  }
  if (!hold.options) hold.options = parent.options;
  if (preparedReservations.has(hold)) return;
  preparedReservations.add(hold);
  installReservedTransactions(hold);
}

function installReservedTransactions(hold: ReservedSql): void {
  if (typeof hold.unsafe !== "function") throw new Error("reserved postgres connection has no unsafe()");
  let savepoints = 0;

  hold.savepoint = async (nameOrFn: unknown, maybeFn?: unknown) => {
    const fn = typeof nameOrFn === "function" ? nameOrFn : maybeFn;
    if (typeof fn !== "function") throw new Error("savepoint requires a callback");
    const name = `sp${++savepoints}`;
    await hold.unsafe(`savepoint ${name}`);
    try {
      return await fn(hold);
    } catch (error) {
      try {
        await hold.unsafe(`rollback to savepoint ${name}`);
      } catch (rollbackError) {
        dirtyReservations.add(hold);
        console.error("[db] savepoint rollback failed", errorText(rollbackError));
      }
      throw error;
    }
  };

  hold.begin = async (optionsOrFn: unknown, maybeFn?: unknown) => {
    const fn = typeof optionsOrFn === "function" ? optionsOrFn : maybeFn;
    const mode = typeof optionsOrFn === "string" ? optionsOrFn.replace(/[^a-z ]/gi, "").trim() : "";
    if (typeof fn !== "function") throw new Error("begin requires a callback");
    await hold.unsafe(mode ? `begin ${mode}` : "begin");
    try {
      const result = await fn(hold);
      await hold.unsafe("commit");
      return result;
    } catch (error) {
      try {
        await hold.unsafe("rollback");
        dirtyReservations.delete(hold);
      } catch (rollbackError) {
        dirtyReservations.add(hold);
        console.error("[db] rollback failed", errorText(rollbackError));
      }
      throw error;
    }
  };
}

function releaseQuietly(hold: { release?: () => void } | null | undefined): void {
  if (!hold || typeof hold.release !== "function") return;
  try {
    hold.release();
  } catch (error) {
    console.error("[db] release failed", errorText(error));
  }
}

function reserveWithTimeout(sql: ReservableSql, timeoutMs: number): Promise<ReservedSql> {
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Attach handlers immediately so a late resolve/reject cannot float, and so a
  // connection that arrives after the timeout is released instead of leaked.
  const reserved = sql.reserve().then(
    (hold) => {
      if (timedOut || hold == null) {
        releaseQuietly(hold);
        return undefined;
      }
      return hold;
    },
    (error: unknown) => {
      if (timedOut) {
        console.error("[db] reserve failed after timeout", errorText(error));
        return undefined;
      }
      throw error;
    },
  );
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      resolve(undefined);
    }, timeoutMs);
  });
  return Promise.race([reserved, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  }).then((hold) => {
    if (!hold) throw new ReserveTimeoutError(timeoutMs);
    return hold;
  });
}

function lockGranted(rows: unknown): boolean {
  if (!Array.isArray(rows)) throw new Error("advisory lock query returned an unexpected result");
  const first = rows[0] as { locked?: unknown } | undefined;
  return Boolean(first?.locked);
}

async function suspendStatementTimeout(hold: ReservedSql): Promise<string | null> {
  try {
    const rows = await hold`select current_setting('statement_timeout') as statement_timeout`;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const raw = (rows[0] as { statement_timeout?: unknown } | undefined)?.statement_timeout;
    if (raw == null || raw === "") return null;
    const previous = String(raw);
    await hold`select set_config('statement_timeout', '0', false)`;
    return previous;
  } catch (error) {
    console.error("[db] suspend statement_timeout failed", errorText(error));
    return null;
  }
}

async function restoreStatementTimeout(hold: ReservedSql, previous: string | null): Promise<void> {
  if (previous == null) return;
  try {
    await hold`select set_config('statement_timeout', ${previous}, false)`;
  } catch (error) {
    console.error("[db] restore statement_timeout failed", errorText(error));
  }
}

async function recoverDirtyTransaction(hold: ReservedSql): Promise<void> {
  if (!dirtyReservations.has(hold)) return;
  try {
    await hold.unsafe("rollback");
    dirtyReservations.delete(hold);
  } catch (error) {
    console.error("[db] rollback before release failed", errorText(error));
  }
}

/**
 * Session advisory lock pinned to one pooled connection.
 * The callback must use the provided `db` (not `getDb()`): the connection is reserved,
 * so a nested checkout from the same pool can stall when every connection is busy.
 * The lock is not a transaction, so the callback may do further DB work on `db` without
 * sitting `idle in transaction` while it waits.
 * `statement_timeout` is cleared for the callback (stats, cycles, usage) and restored
 * before the connection returns to the pool.
 */
export async function tryAdvisoryLock<T>(key: number, fn: (db: Database) => Promise<T>): Promise<{ acquired: true; value: T } | { acquired: false }> {
  return tryAdvisoryLockWith(pooledSql(), key, fn, { timeoutMs: resolvePoolOptions(process.env).reserveTimeoutMs });
}

/** Same protocol as `tryAdvisoryLock`, with an injectable reserve handle for tests. */
export async function tryAdvisoryLockWith<T>(
  sql: ReservableSql,
  key: number,
  fn: (db: Database) => Promise<T>,
  options?: AdvisoryLockOptions,
): Promise<{ acquired: true; value: T } | { acquired: false }> {
  const timeoutMs = options?.timeoutMs != null && Number.isInteger(options.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs
    : resolvePoolOptions(process.env).reserveTimeoutMs;
  const hold = await reserveWithTimeout(sql, timeoutMs);
  let acquired = false;
  let previousTimeout: string | null = null;
  const open = options?.openDatabase ?? ((reserved: ReservedSql) => drizzle(reserved as unknown as ReturnType<typeof postgres>, { schema }));
  try {
    const rows = await hold`select pg_try_advisory_lock(${key}) as locked`;
    if (!lockGranted(rows)) return { acquired: false };
    acquired = true;
    prepareReservedClient(sql, hold);
    const db = open(hold);
    previousTimeout = await suspendStatementTimeout(hold);
    const value = await fn(db);
    return { acquired: true, value };
  } finally {
    await recoverDirtyTransaction(hold);
    await restoreStatementTimeout(hold, previousTimeout);
    if (acquired) {
      try {
        await hold`select pg_advisory_unlock(${key})`;
      } catch (error) {
        console.error("[db] advisory unlock failed", errorText(error));
      }
    }
    releaseQuietly(hold);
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
