import { sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";
import { flushUsageBuffer, snapshotStorage } from "../queries/usage.js";

export async function runUsageJob(): Promise<{ ran: boolean; flushed: number; bytes: number; files: number }> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const rows = await tx.execute<{ locked: boolean }>(sql`SELECT pg_try_advisory_xact_lock(481516236) AS locked`);
    const locked = Boolean(asRows<{ locked: boolean }>(rows)[0]?.locked);
    if (!locked) return { ran: false, flushed: 0, bytes: 0, files: 0 };
    const flushed = await flushUsageBuffer();
    const snap = await snapshotStorage();
    return { ran: true, flushed, bytes: snap.bytes, files: snap.files };
  });
}
