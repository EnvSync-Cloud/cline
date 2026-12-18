import { sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";

export type WorkspaceAnalytics = {
  days: number;
  issuesOpened: number;
  issuesCompleted: number;
  openReviews: number;
  docsEdited: number;
  releasesInProgress: number;
  initiativesByHealth: { health: string; count: number }[];
  completedByDay: { day: string; count: number }[];
  timeByUser: { name: string; seconds: number }[];
};

const RANGES = new Set([7, 14, 30]);

function rangeDays(days: number) {
  return RANGES.has(days) ? days : 14;
}

function dayKey(offset: number, today: Date) {
  const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

export async function workspaceAnalytics(daysInput: number): Promise<WorkspaceAnalytics> {
  const days = rangeDays(daysInput);
  const db = getDb();
  const span = sql.raw(`interval '${days} days'`);
  const [opened, completed, reviews, docsEdited, releases, health, byDay, time] = await Promise.all([
    db.execute<{ count: number }>(sql`select count(*)::int as count from issues where trashed_at is null and created_at >= now() - ${span}`),
    db.execute<{ count: number }>(sql`select count(*)::int as count from issues where trashed_at is null and completed_at >= now() - ${span}`),
    db.execute<{ count: number }>(sql`select count(*)::int as count from external_links where kind = 'pr' and state in ('open', 'draft')`),
    db.execute<{ count: number }>(sql`select count(*)::int as count from docs where kind = 'page' and updated_at >= now() - ${span}`),
    db.execute<{ count: number }>(sql`select count(*)::int as count from releases where status = 'unreleased'`),
    db.execute<{ health: string; count: number }>(sql`select health, count(*)::int as count from initiatives group by health`),
    db.execute<{ day: string; count: number }>(sql`
      select to_char(completed_at at time zone 'utc', 'YYYY-MM-DD') as day, count(*)::int as count
      from issues
      where trashed_at is null and completed_at >= now() - ${span}
      group by day
    `),
    db.execute<{ name: string | null; email: string; seconds: number }>(sql`
      select u.name, u.email,
        coalesce(sum(coalesce(t.duration_seconds, extract(epoch from (t.ended_at - t.started_at))::int, 0)), 0)::int as seconds
      from issue_time_entries t
      join users u on u.id = t.user_id
      where t.logged_on >= (current_date - ${sql.raw(`interval '${days} days'`)})
      group by u.id, u.name, u.email
      order by seconds desc
      limit 8
    `),
  ]);
  const countOf = (result: unknown) => Number(asRows<{ count: number }>(result)[0]?.count ?? 0);
  const today = new Date();
  const counts = new Map(asRows<{ day: string; count: number }>(byDay).map((row) => [String(row.day).slice(0, 10), Number(row.count)]));
  const completedByDay = Array.from({ length: days }, (_, index) => {
    const day = dayKey(days - 1 - index, today);
    return { day, count: counts.get(day) ?? 0 };
  });
  return {
    days,
    issuesOpened: countOf(opened),
    issuesCompleted: countOf(completed),
    openReviews: countOf(reviews),
    docsEdited: countOf(docsEdited),
    releasesInProgress: countOf(releases),
    initiativesByHealth: asRows<{ health: string; count: number }>(health).map((row) => ({ health: String(row.health), count: Number(row.count) })),
    completedByDay,
    timeByUser: asRows<{ name: string | null; email: string; seconds: number }>(time).map((row) => ({
      name: row.name?.trim() || row.email,
      seconds: Number(row.seconds) || 0,
    })),
  };
}
