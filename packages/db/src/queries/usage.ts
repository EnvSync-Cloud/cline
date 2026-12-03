import { getRedis } from "@cline/cache";
import { USAGE_GAUGES, USAGE_METRICS, type UsageMetric } from "@cline/config";
import { sql } from "drizzle-orm";
import { asRows, getDb, tryAdvisoryLock, type Database } from "../client.js";

type CounterDb = Pick<Database, "execute">;
type UsageBucket = { day: string; userId: string | null; metric: string; amount: number };
type SpillDelta = UsageBucket & { key: string };

const USAGE_FLUSH_MS = 3000;
const pendingUsage = new Map<string, UsageBucket>();
let usageTimer: ReturnType<typeof setTimeout> | null = null;
let usageChain: Promise<void> = Promise.resolve();
let usageExitHooked = false;

function usageKey(day: string, userId: string | null, metric: string): string {
  return `${day}|${userId ?? ""}|${metric}`;
}

function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = usageChain.then(fn, fn);
  usageChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const GAUGES = new Set<string>(USAGE_GAUGES);

export type UsagePoint = { day: string; metric: string; value: number };
export type UsageUserRow = { userId: string; name: string; email: string; values: Record<string, number> };
export type UsageLimitRow = { metric: string; softLimit: number | null; hardLimit: number | null };
export type TimeRollup = { id: string; label: string; seconds: number };
export type UsageDashboard = {
  from: string;
  to: string;
  metric: string;
  userId: string | null;
  series: UsagePoint[];
  totals: Record<string, number>;
  users: UsageUserRow[];
  limits: UsageLimitRow[];
  warnings: { metric: string; level: "soft" | "hard"; value: number; limit: number }[];
  timeByUser: TimeRollup[];
  timeByProject: TimeRollup[];
};

export function isUsageMetric(value: string): value is UsageMetric {
  return (USAGE_METRICS as readonly string[]).includes(value);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function clampRange(from?: string, to?: string): { from: string; to: string } {
  const end = to && DAY.test(to) ? to : today();
  const startDefault = new Date(`${end}T00:00:00.000Z`);
  startDefault.setUTCDate(startDefault.getUTCDate() - 29);
  const start = from && DAY.test(from) ? from : startDefault.toISOString().slice(0, 10);
  const startMs = Date.parse(`${start}T00:00:00.000Z`);
  const endMs = Date.parse(`${end}T00:00:00.000Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs > endMs) return { from: startDefault.toISOString().slice(0, 10), to: end };
  const max = 366 * 24 * 60 * 60 * 1000;
  if (endMs - startMs > max) {
    const clipped = new Date(endMs - max);
    return { from: clipped.toISOString().slice(0, 10), to: end };
  }
  return { from: start, to: end };
}

function numberOf(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function dayText(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function rememberUsage(day: string, userId: string | null, metric: string, amount: number): void {
  if (!amount) return;
  const key = usageKey(day, userId, metric);
  const current = pendingUsage.get(key);
  if (current) current.amount += amount;
  else pendingUsage.set(key, { day, userId, metric, amount });
  armUsageFlush();
}

function drainUsage(): UsageBucket[] {
  const rows = [...pendingUsage.values()];
  pendingUsage.clear();
  return rows;
}

function restoreUsage(rows: UsageBucket[]): void {
  for (const row of rows) rememberUsage(row.day, row.userId, row.metric, row.amount);
}

function armUsageFlush(): void {
  if (usageTimer) return;
  usageTimer = setTimeout(() => {
    usageTimer = null;
    void flushUsageBuffer().catch((error) => {
      console.error("[usage] flush failed", error instanceof Error ? error.message : error);
    });
  }, USAGE_FLUSH_MS);
  usageTimer.unref?.();
  if (!usageExitHooked) {
    usageExitHooked = true;
    process.once("beforeExit", () => {
      if (pendingUsage.size === 0) return;
      void flushUsageBuffer().catch((error) => {
        console.error("[usage] flush on exit failed", error instanceof Error ? error.message : error);
      });
    });
  }
}

export function stopUsageFlush(): void {
  if (usageTimer) clearTimeout(usageTimer);
  usageTimer = null;
}

async function writeCounters(db: CounterDb, rows: UsageBucket[]): Promise<void> {
  const merged = new Map<string, UsageBucket>();
  for (const row of rows) {
    if (!row.amount) continue;
    const key = usageKey(row.day, row.userId, row.metric);
    const current = merged.get(key);
    if (current) current.amount += row.amount;
    else merged.set(key, { ...row });
  }
  const batch = [...merged.values()];
  const users = batch.filter((row) => row.userId);
  const workspace = batch.filter((row) => !row.userId);
  if (users.length > 0) {
    const values = sql.join(
      users.map((row) => sql`(${row.day}::date, ${row.userId}::uuid, ${row.metric}, ${row.amount})`),
      sql`, `,
    );
    await db.execute(sql`
      INSERT INTO usage_daily (day, user_id, metric, value)
      VALUES ${values}
      ON CONFLICT (day, user_id, metric) WHERE user_id IS NOT NULL
      DO UPDATE SET value = usage_daily.value + EXCLUDED.value
    `);
  }
  if (workspace.length > 0) {
    const values = sql.join(
      workspace.map((row) => sql`(${row.day}::date, NULL, ${row.metric}, ${row.amount})`),
      sql`, `,
    );
    await db.execute(sql`
      INSERT INTO usage_daily (day, user_id, metric, value)
      VALUES ${values}
      ON CONFLICT (day, metric) WHERE user_id IS NULL
      DO UPDATE SET value = usage_daily.value + EXCLUDED.value
    `);
  }
}

async function setGauge(day: string, userId: string | null, metric: string, amount: number, db: CounterDb = getDb()): Promise<void> {
  if (userId) {
    await db.execute(sql`
      INSERT INTO usage_daily (day, user_id, metric, value)
      VALUES (${day}::date, ${userId}::uuid, ${metric}, ${amount})
      ON CONFLICT (day, user_id, metric) WHERE user_id IS NOT NULL
      DO UPDATE SET value = EXCLUDED.value
    `);
    return;
  }
  await db.execute(sql`
    INSERT INTO usage_daily (day, user_id, metric, value)
    VALUES (${day}::date, NULL, ${metric}, ${amount})
    ON CONFLICT (day, metric) WHERE user_id IS NULL
    DO UPDATE SET value = EXCLUDED.value
  `);
}

async function bufferDelta(day: string, userId: string | null, metric: string, amount: number): Promise<void> {
  const redis = await getRedis();
  if (!redis.available) return;
  const key = `usage:buf:${day}:${userId ?? "ws"}:${metric}`;
  const current = numberOf(await redis.get(key));
  await redis.set(key, String(current + amount), 7 * 24 * 60 * 60);
  const seen = await redis.get(key);
  if (seen == null) return;
  const index = (await redis.get("usage:buf:index")) ?? "";
  const keys = new Set(index.split(",").filter(Boolean));
  keys.add(key);
  await redis.set("usage:buf:index", [...keys].join(","), 7 * 24 * 60 * 60);
}

/** Queue a counter. The request path does not wait on the hot usage_daily rows. */
export async function bumpUsage(metric: UsageMetric, userId?: string | null, amount = 1): Promise<void> {
  try {
    if (!isUsageMetric(metric) || !Number.isFinite(amount) || amount === 0 || GAUGES.has(metric)) return;
    const day = today();
    const user = userId && UUID.test(userId) ? userId : null;
    if (user) rememberUsage(day, user, metric, amount);
    rememberUsage(day, null, metric, amount);
  } catch (error) {
    console.error("[usage] enqueue failed", error instanceof Error ? error.message : error);
  }
}

export const noteUsage = bumpUsage;

export function noteUsageSoon(metric: UsageMetric, userId?: string | null, amount = 1): void {
  void bumpUsage(metric, userId, amount).catch(() => undefined);
}

async function readSpill(): Promise<SpillDelta[]> {
  const redis = await getRedis();
  if (!redis.available) return [];
  const index = (await redis.get("usage:buf:index")) ?? "";
  const keys = index.split(",").filter(Boolean);
  const deltas: SpillDelta[] = [];
  const drop: string[] = [];
  for (const key of keys) {
    const match = /^usage:buf:(\d{4}-\d{2}-\d{2}):([^:]+):([a-z_]+)$/.exec(key);
    const amount = numberOf(await redis.get(key));
    if (!match || amount === 0 || !isUsageMetric(match[3] ?? "")) {
      await redis.del(key);
      drop.push(key);
      continue;
    }
    const rawUser = match[2] === "ws" ? null : match[2] ?? null;
    deltas.push({
      key,
      day: match[1] ?? today(),
      userId: rawUser && UUID.test(rawUser) ? rawUser : null,
      metric: match[3] ?? "",
      amount,
    });
  }
  if (drop.length > 0) {
    const gone = new Set(drop);
    await redis.set("usage:buf:index", keys.filter((key) => !gone.has(key)).join(","), 7 * 24 * 60 * 60);
  }
  return deltas;
}

async function ackSpill(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const redis = await getRedis();
  if (!redis.available) return;
  const done = new Set(keys);
  for (const key of keys) await redis.del(key);
  const index = (await redis.get("usage:buf:index")) ?? "";
  await redis.set("usage:buf:index", index.split(",").filter((key) => key && !done.has(key)).join(","), 7 * 24 * 60 * 60);
}

async function spillToRedis(rows: UsageBucket[]): Promise<void> {
  for (const row of rows) await bufferDelta(row.day, row.userId, row.metric, row.amount);
}

/** Write queued counters and any Redis spill. Safe to call from the request process; it does not run inside a caller transaction. */
export async function flushUsageBuffer(): Promise<number> {
  return exclusive(async () => {
    const memory = drainUsage();
    let spill: SpillDelta[] = [];
    try {
      spill = await readSpill();
    } catch (error) {
      console.error("[usage] spill read failed", error instanceof Error ? error.message : error);
      restoreUsage(memory);
      return 0;
    }
    if (memory.length === 0 && spill.length === 0) return 0;
    try {
      await writeCounters(getDb(), [...memory, ...spill]);
      await ackSpill(spill.map((row) => row.key));
      return memory.length + spill.length;
    } catch (error) {
      console.error("[usage] flush failed", error instanceof Error ? error.message : error);
      try {
        await spillToRedis(memory);
      } catch (spillError) {
        console.error("[usage] spill failed", spillError instanceof Error ? spillError.message : spillError);
        restoreUsage(memory);
      }
      return 0;
    }
  });
}

/** Cron entry. Redis I/O stays outside the DB transaction; SQL uses the reserved lock connection. */
export async function applyScheduledUsage(): Promise<{ ran: boolean; flushed: number; bytes: number; files: number }> {
  return exclusive(async () => {
    const memory = drainUsage();
    let spill: SpillDelta[] = [];
    try {
      spill = await readSpill();
    } catch (error) {
      console.error("[usage] spill read failed", error instanceof Error ? error.message : error);
    }
    try {
      const saved = await tryAdvisoryLock(481516236, (db) =>
        db.transaction(async (tx) => {
          await writeCounters(tx, [...memory, ...spill]);
          const snap = await snapshotStorage(tx);
          return { flushed: memory.length + spill.length, bytes: snap.bytes, files: snap.files };
        }),
      );
      if (!saved.acquired) {
        restoreUsage(memory);
        return { ran: false, flushed: 0, bytes: 0, files: 0 };
      }
      try {
        await ackSpill(spill.map((row) => row.key));
      } catch (error) {
        console.error("[usage] spill ack failed", error instanceof Error ? error.message : error);
      }
      return { ran: true, ...saved.value };
    } catch (error) {
      restoreUsage(memory);
      throw error;
    }
  });
}

export async function snapshotStorage(db: CounterDb = getDb()): Promise<{ bytes: number; files: number }> {
  const rows = asRows<{ bytes: unknown; files: unknown }>(await db.execute(sql`
    SELECT COALESCE(SUM(COALESCE(size_bytes, byte_size, 0)), 0)::bigint AS bytes,
           COUNT(*)::bigint AS files
    FROM media_objects
    WHERE deleted_at IS NULL
  `));
  const bytes = numberOf(rows[0]?.bytes);
  const files = numberOf(rows[0]?.files);
  const day = today();
  await setGauge(day, null, "storage_bytes", bytes, db);
  await setGauge(day, null, "media_files", files, db);
  const people = asRows<{ user_id: string; bytes: unknown; files: unknown }>(await db.execute(sql`
    SELECT uploaded_by AS user_id,
           COALESCE(SUM(COALESCE(size_bytes, byte_size, 0)), 0)::bigint AS bytes,
           COUNT(*)::bigint AS files
    FROM media_objects
    WHERE deleted_at IS NULL AND uploaded_by IS NOT NULL
    GROUP BY uploaded_by
  `));
  for (const row of people) {
    await setGauge(day, row.user_id, "storage_bytes", numberOf(row.bytes), db);
    await setGauge(day, row.user_id, "media_files", numberOf(row.files), db);
  }
  return { bytes, files };
}

function fillDays(from: string, to: string, values: Map<string, number>): UsagePoint[] {
  const points: UsagePoint[] = [];
  const cursor = new Date(`${from}T00:00:00.000Z`);
  const end = Date.parse(`${to}T00:00:00.000Z`);
  while (cursor.getTime() <= end) {
    const day = cursor.toISOString().slice(0, 10);
    points.push({ day, metric: "", value: values.get(day) ?? 0 });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return points;
}

export async function getUsageSeries(input: { from?: string; to?: string; metric?: string; userId?: string | null } = {}): Promise<UsageDashboard> {
  const range = clampRange(input.from, input.to);
  const metric = input.metric && isUsageMetric(input.metric) ? input.metric : "api_calls";
  const userId = input.userId && UUID.test(input.userId) ? input.userId : null;
  const db = getDb();
  const scoped = userId
    ? sql`user_id = ${userId}::uuid`
    : sql`user_id IS NULL`;
  const daily = asRows<{ day: unknown; metric: string; value: unknown }>(await db.execute(sql`
    SELECT day, metric, value
    FROM usage_daily
    WHERE day >= ${range.from}::date AND day <= ${range.to}::date AND ${scoped}
    ORDER BY day
  `));
  const byDay = new Map<string, number>();
  for (const row of daily) {
    if (row.metric !== metric) continue;
    byDay.set(dayText(row.day), numberOf(row.value));
  }
  const series = fillDays(range.from, range.to, byDay).map((point) => ({ ...point, metric }));
  const totals: Record<string, number> = {};
  for (const name of USAGE_METRICS) totals[name] = 0;
  if (userId) {
    for (const name of USAGE_METRICS) {
      const rows = asRows<{ value: unknown }>(await db.execute(sql`
        SELECT ${GAUGES.has(name) ? sql`value` : sql`SUM(value)`} AS value
        FROM usage_daily
        WHERE user_id = ${userId}::uuid AND metric = ${name}
          AND day >= ${range.from}::date AND day <= ${range.to}::date
        ${GAUGES.has(name) ? sql`ORDER BY day DESC LIMIT 1` : sql``}
      `));
      totals[name] = numberOf(rows[0]?.value);
    }
  } else {
    for (const row of daily) {
      if (GAUGES.has(row.metric)) totals[row.metric] = numberOf(row.value);
      else totals[row.metric] = (totals[row.metric] ?? 0) + numberOf(row.value);
    }
  }
  const userRows = asRows<{ user_id: string; name: string | null; email: string; metric: string; value: unknown }>(await db.execute(sql`
    SELECT u.id AS user_id, u.name, u.email, d.metric,
           CASE WHEN d.metric IN ('storage_bytes', 'media_files') THEN (
             SELECT value FROM usage_daily latest
             WHERE latest.user_id = u.id AND latest.metric = d.metric
               AND latest.day >= ${range.from}::date AND latest.day <= ${range.to}::date
             ORDER BY latest.day DESC LIMIT 1
           ) ELSE SUM(d.value) END AS value
    FROM usage_daily d
    JOIN users u ON u.id = d.user_id
    WHERE d.user_id IS NOT NULL AND d.day >= ${range.from}::date AND d.day <= ${range.to}::date
    GROUP BY u.id, u.name, u.email, d.metric
  `));
  const users = new Map<string, UsageUserRow>();
  for (const row of userRows) {
    const current = users.get(row.user_id) ?? { userId: row.user_id, name: row.name || row.email, email: row.email, values: {} };
    current.values[row.metric] = numberOf(row.value);
    users.set(row.user_id, current);
  }
  const limits = asRows<{ metric: string; soft_limit: unknown; hard_limit: unknown }>(await db.execute(sql`
    SELECT metric, soft_limit, hard_limit FROM usage_limits ORDER BY metric
  `)).map((row) => ({
    metric: row.metric,
    softLimit: row.soft_limit == null ? null : numberOf(row.soft_limit),
    hardLimit: row.hard_limit == null ? null : numberOf(row.hard_limit),
  }));
  const warnings: UsageDashboard["warnings"] = [];
  for (const limit of limits) {
    const value = totals[limit.metric] ?? 0;
    if (limit.hardLimit != null && value >= limit.hardLimit) warnings.push({ metric: limit.metric, level: "hard", value, limit: limit.hardLimit });
    else if (limit.softLimit != null && value >= limit.softLimit) warnings.push({ metric: limit.metric, level: "soft", value, limit: limit.softLimit });
  }
  const timeByUser = asRows<{ id: string; label: string; seconds: unknown }>(await db.execute(sql`
    SELECT u.id, COALESCE(NULLIF(u.name, ''), u.email) AS label, COALESCE(SUM(e.duration_seconds), 0)::bigint AS seconds
    FROM issue_time_entries e
    JOIN users u ON u.id = e.user_id
    WHERE e.logged_on >= ${range.from}::date AND e.logged_on <= ${range.to}::date
    GROUP BY u.id, u.name, u.email
    ORDER BY seconds DESC
  `)).map((row) => ({ id: row.id, label: row.label, seconds: numberOf(row.seconds) }));
  const timeByProject = asRows<{ id: string; label: string; seconds: unknown }>(await db.execute(sql`
    SELECT p.id, p.name AS label, COALESCE(SUM(e.duration_seconds), 0)::bigint AS seconds
    FROM issue_time_entries e
    JOIN issues i ON i.id = e.issue_id
    JOIN projects p ON p.id = COALESCE(
      (SELECT ip.project_id FROM issue_projects ip WHERE ip.issue_id = i.id AND ip.is_primary ORDER BY ip.project_id LIMIT 1),
      i.project_id
    )
    WHERE e.logged_on >= ${range.from}::date AND e.logged_on <= ${range.to}::date
    GROUP BY p.id, p.name
    ORDER BY seconds DESC
  `)).map((row) => ({ id: row.id, label: row.label, seconds: numberOf(row.seconds) }));
  return { ...range, metric, userId, series, totals, users: [...users.values()], limits, warnings, timeByUser, timeByProject };
}

export async function loadUsageDashboard(input: { from?: string; to?: string; metric?: string; userId?: string | null } = {}): Promise<UsageDashboard> {
  await flushUsageBuffer().catch(() => 0);
  await snapshotStorage().catch(() => undefined);
  return getUsageSeries(input);
}

export async function listUsageLimits(): Promise<UsageLimitRow[]> {
  const rows = asRows<{ metric: string; soft_limit: unknown; hard_limit: unknown }>(await getDb().execute(sql`
    SELECT metric, soft_limit, hard_limit FROM usage_limits ORDER BY metric
  `));
  return rows.map((row) => ({
    metric: row.metric,
    softLimit: row.soft_limit == null ? null : numberOf(row.soft_limit),
    hardLimit: row.hard_limit == null ? null : numberOf(row.hard_limit),
  }));
}

export async function setUsageLimit(metric: string, softLimit: number | null, hardLimit: number | null): Promise<void> {
  if (!isUsageMetric(metric)) throw new Error("Unknown usage metric.");
  if (softLimit != null && (!Number.isInteger(softLimit) || softLimit < 0)) throw new Error("Soft limit must be empty or a non-negative integer.");
  if (hardLimit != null && (!Number.isInteger(hardLimit) || hardLimit < 0)) throw new Error("Hard limit must be empty or a non-negative integer.");
  if (softLimit != null && hardLimit != null && hardLimit < softLimit) throw new Error("Hard limit cannot be below the soft limit.");
  await getDb().execute(sql`
    INSERT INTO usage_limits (metric, soft_limit, hard_limit)
    VALUES (${metric}, ${softLimit}, ${hardLimit})
    ON CONFLICT (metric) DO UPDATE SET soft_limit = EXCLUDED.soft_limit, hard_limit = EXCLUDED.hard_limit
  `);
}
