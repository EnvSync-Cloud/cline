import { tryAdvisoryLock } from "../client.js";
import { ensureUpcomingCycles } from "../queries/cycles.js";

export async function runCycleJob(teamId?: string): Promise<{ ran: boolean }> {
  // Lock on one reserved connection, then run the job on that same handle.
  // ensureUpcomingCycles used to call getDb() from inside the lock transaction and could stall the pool.
  const result = await tryAdvisoryLock(481516234, (db) => db.transaction((tx) => ensureUpcomingCycles(teamId, tx)));
  return { ran: result.acquired };
}
