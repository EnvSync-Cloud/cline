import { sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";
import { reconcileCycleStats, reconcileDailyStats } from "../queries/stats.js";

export async function runStatsJob(): Promise<{ ran: boolean }> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const rows = await tx.execute<{ locked: boolean }>(sql`SELECT pg_try_advisory_xact_lock(481516235) AS locked`);
    const locked = Boolean(asRows<{ locked: boolean }>(rows)[0]?.locked);
    if (!locked) return { ran: false };
    await reconcileDailyStats();
    await reconcileCycleStats();
    return { ran: true };
  });
}
