import { sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";
import { ensureUpcomingCycles } from "../queries/cycles.js";

export async function runCycleJob(teamId?: string): Promise<{ ran: boolean }> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const rows = await tx.execute<{ locked: boolean }>(sql`SELECT pg_try_advisory_xact_lock(481516234) AS locked`);
    const locked = Boolean(asRows<{ locked: boolean }>(rows)[0]?.locked);
    if (!locked) return { ran: false };
    await ensureUpcomingCycles(teamId);
    return { ran: true };
  });
}
