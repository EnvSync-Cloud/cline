import { tryAdvisoryLock } from "../client.js";
import { reconcileCycleStats, reconcileDailyStats } from "../queries/stats.js";

export async function runStatsJob(): Promise<{ ran: boolean }> {
  const result = await tryAdvisoryLock(481516235, (db) =>
    db.transaction(async (tx) => {
      await reconcileDailyStats(tx);
      await reconcileCycleStats(tx);
    }),
  );
  return { ran: result.acquired };
}
