import { getRedis } from "@cline/cache";
import { USAGE_GAUGES, USAGE_METRICS, type UsageMetric } from "@cline/config";
import { sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";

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

async function addCounter(day: string, userId: string | null, metric: string, amount: number): Promise<void> {
  if (userId) {
    await getDb().execute(sql`
      INSERT INTO usage_daily (day, user_id, metric, value)
      VALUES (${day}::date, ${userId}::uuid, ${metric}, ${amount})
      ON CONFLICT (day, user_id, metric) WHERE user_id IS NOT NULL
      DO UPDATE SET value = usage_daily.value + EXCLUDED.value
    `);
    return;
  }
  await getDb().execute(sql`
    INSERT INTO usage_daily (day, user_id, metric, value)
    VALUES (${day}::date, NULL, ${metric}, ${amount})
    ON CONFLICT (day, metric) WHERE user_id IS NULL
    DO UPDATE SET value = usage_daily.value + EXCLUDED.value
  `);
}

async function setGauge(day: string, userId: string | null, metric: string, amount: number): Promise<void> {
  if (userId) {
    await getDb().execute(sql`
      INSERT INTO usage_daily (day, user_id, metric, value)
      VALUES (${day}::date, ${userId}::uuid, ${metric}, ${amount})
      ON CONFLICT (day, user_id, metric) WHERE user_id IS NOT NULL
      DO UPDATE SET value = EXCLUDED.value
    `);
    return;
  }
  await getDb().execute(sql`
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

/** Postgres is the counter. Redis only keeps a delta when that write fails. */
export async function bumpUsage(metric: UsageMetric, userId?: string | null, amount = 1): Promise<void> {
  try {
    if (!isUsageMetric(metric) || !Number.isFinite(amount) || amount === 0 || GAUGES.has(metric)) return;
    const day = today();
    const user = userId && UUID.test(userId) ? userId : null;
    let userOk = !user;
    let workspaceOk = false;
    if (user) {
      try {
        await addCounter(day, user, metric, amount);
        userOk = true;
      } catch {
        userOk = false;
      }
    }
    try {
      await addCounter(day, null, metric, amount);
      workspaceOk = true;
    } catch {
      workspaceOk = false;
    }
    if (!userOk && user) await bufferDelta(day, user, metric, amount);
    if (!workspaceOk) await bufferDelta(day, null, metric, amount);
  } catch {
    // Usage must not fail the caller.
  }
}

export const noteUsage = bumpUsage;

export function noteUsageSoon(metric: UsageMetric, userId?: string | null, amount = 1): void {
  void bumpUsage(metric, userId, amount).catch(() => undefined);
}

export async function flushUsageBuffer(): Promise<number> {
  const redis = await getRedis();
  if (!redis.available) return 0;
  const index = (await redis.get("usage:buf:index")) ?? "";
  const remain: string[] = [];
  let flushed = 0;
  for (const key of index.split(",").filter(Boolean)) {
    const match = /^usage:buf:(\d{4}-\d{2}-\d{2}):([^:]+):([a-z_]+)$/.exec(key);
    const amount = numberOf(await redis.get(key));
    if (!match || amount === 0 || !isUsageMetric(match[3] ?? "")) {
      await redis.del(key);
      continue;
    }
    const user = match[2] === "ws" ? null : match[2] ?? null;
    try {
      await addCounter(match[1] ?? today(), user && UUID.test(user) ? user : null, match[3] ?? "", amount);
      await redis.del(key);
      flushed += 1;
    } catch {
      remain.push(key);
    }
  }
  if (index) await redis.set("usage:buf:index", remain.join(","), 7 * 24 * 60 * 60);
  return flushed;
}

export async function snapshotStorage(): Promise<{ bytes: number; files: number }> {
  const rows = asRows<{ bytes: unknown; files: unknown }>(await getDb().execute(sql`
    SELECT COALESCE(SUM(COALESCE(size_bytes, byte_size, 0)), 0)::bigint AS bytes,
           COUNT(*)::bigint AS files
    FROM media_objects
    WHERE deleted_at IS NULL
  `));
  const bytes = numberOf(rows[0]?.bytes);
  const files = numberOf(rows[0]?.files);
  const day = today();
  await setGauge(day, null, "storage_bytes", bytes);
  await setGauge(day, null, "media_files", files);
  const people = asRows<{ user_id: string; bytes: unknown; files: unknown }>(await getDb().execute(sql`
    SELECT uploaded_by AS user_id,
           COALESCE(SUM(COALESCE(size_bytes, byte_size, 0)), 0)::bigint AS bytes,
           COUNT(*)::bigint AS files
    FROM media_objects
    WHERE deleted_at IS NULL AND uploaded_by IS NOT NULL
    GROUP BY uploaded_by
  `));
  for (const row of people) {
    await setGauge(day, row.user_id, "storage_bytes", numberOf(row.bytes));
    await setGauge(day, row.user_id, "media_files", numberOf(row.files));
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
