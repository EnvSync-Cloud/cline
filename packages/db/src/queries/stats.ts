import { sql } from "drizzle-orm";
import { getDb, type Database } from "../client.js";

type Exec = Pick<Database, "execute">;

export async function bumpProjectStats(projectIds: string[], kind: "completed" | "started"): Promise<void> {
  const ids = [...new Set(projectIds.filter(Boolean))];
  if (ids.length === 0) return;
  const completed = kind === "completed" ? 1 : 0;
  const started = kind === "started" ? 1 : 0;
  for (const projectId of ids) {
    await getDb().execute(sql`
      INSERT INTO project_daily_stats (project_id, day, scope_count, started_count, completed_count)
      VALUES (${projectId}, current_date, 0, ${started}, ${completed})
      ON CONFLICT (project_id, day) DO UPDATE SET
        started_count = project_daily_stats.started_count + ${started},
        completed_count = project_daily_stats.completed_count + ${completed}
    `);
  }
}

export async function bumpCycleStats(cycleId: string | null, kind: "scope" | "started" | "completed"): Promise<void> {
  if (!cycleId) return;
  const scope = kind === "scope" ? 1 : 0;
  const started = kind === "started" ? 1 : 0;
  const completed = kind === "completed" ? 1 : 0;
  await getDb().execute(sql`
    INSERT INTO cycle_daily_stats (cycle_id, day, scope, started, completed)
    VALUES (${cycleId}, current_date, ${scope}, ${started}, ${completed})
    ON CONFLICT (cycle_id, day) DO UPDATE SET
      scope = cycle_daily_stats.scope + ${scope},
      started = cycle_daily_stats.started + ${started},
      completed = cycle_daily_stats.completed + ${completed}
  `);
}

export async function reconcileCycleStats(db: Exec = getDb()): Promise<void> {
  await db.execute(sql`
    INSERT INTO cycle_daily_stats (cycle_id, day, scope, started, completed)
    SELECT c.id, current_date,
      count(i.id)::int,
      count(i.id) FILTER (WHERE i.state IN ('In Progress', 'Done'))::int,
      count(i.id) FILTER (WHERE i.state = 'Done')::int
    FROM cycles c
    LEFT JOIN issues i ON i.cycle_id = c.id AND i.trashed_at IS NULL
    WHERE c.status = 'active'
       OR c.ends_at >= now() - interval '21 days'
       OR c.completed_at >= now() - interval '21 days'
    GROUP BY c.id
    ON CONFLICT (cycle_id, day) DO UPDATE SET
      scope = EXCLUDED.scope,
      started = EXCLUDED.started,
      completed = EXCLUDED.completed
  `);
}

export async function reconcileDailyStats(db: Exec = getDb()): Promise<void> {
  await db.execute(sql`
    INSERT INTO project_daily_stats (project_id, day, scope_count, started_count, completed_count)
    SELECT project_id, current_date,
      count(DISTINCT issue_id)::int,
      count(DISTINCT issue_id) FILTER (WHERE state = 'In Progress')::int,
      count(DISTINCT issue_id) FILTER (WHERE state = 'Done' AND completed_at::date = current_date)::int
    FROM (
      SELECT project_id, id AS issue_id, state, completed_at FROM issues WHERE trashed_at IS NULL AND project_id IS NOT NULL
      UNION
      SELECT ip.project_id, i.id, i.state, i.completed_at FROM issue_projects ip JOIN issues i ON i.id = ip.issue_id WHERE i.trashed_at IS NULL
    ) linked
    GROUP BY project_id
    ON CONFLICT (project_id, day) DO UPDATE SET
      scope_count = EXCLUDED.scope_count,
      started_count = EXCLUDED.started_count,
      completed_count = EXCLUDED.completed_count
  `);
}
