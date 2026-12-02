import type { InboxSource } from "@cline/config";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { getDb } from "../client.js";
import { inboxEvents } from "../schema/inbox.js";

export type InboxEventRecord = {
  id: string;
  source: InboxSource;
  eventType: string;
  deliveryId: string | null;
  repoId: string | null;
  issueId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
};

function toRecord(row: typeof inboxEvents.$inferSelect): InboxEventRecord {
  return {
    id: row.id,
    source: row.source,
    eventType: row.eventType,
    deliveryId: row.deliveryId,
    repoId: row.repoId,
    issueId: row.issueId,
    payload: row.payload ?? {},
    createdAt: row.createdAt.toISOString(),
  };
}

export async function findInboxDelivery(source: InboxSource, deliveryId: string): Promise<InboxEventRecord | null> {
  const [row] = await getDb()
    .select()
    .from(inboxEvents)
    .where(and(eq(inboxEvents.source, source), eq(inboxEvents.deliveryId, deliveryId)))
    .limit(1);
  return row ? toRecord(row) : null;
}

export async function recordInboxEvent(input: {
  source: InboxSource;
  eventType: string;
  deliveryId?: string | null;
  repoId?: string | null;
  issueId?: string | null;
  payload?: Record<string, unknown>;
}): Promise<{ event: InboxEventRecord; duplicate: boolean }> {
  if (input.deliveryId) {
    const existing = await findInboxDelivery(input.source, input.deliveryId);
    if (existing) return { event: existing, duplicate: true };
  }
  const [row] = await getDb()
    .insert(inboxEvents)
    .values({
      source: input.source,
      eventType: input.eventType,
      deliveryId: input.deliveryId ?? null,
      repoId: input.repoId ?? null,
      issueId: input.issueId ?? null,
      payload: input.payload ?? {},
    })
    .returning();
  if (!row) throw new Error("Failed to store the inbox event");
  return { event: toRecord(row), duplicate: false };
}

export async function listInboxEvents(limit = 50): Promise<InboxEventRecord[]> {
  const rows = await getDb().select().from(inboxEvents).where(isNotNull(inboxEvents.id)).orderBy(desc(inboxEvents.createdAt)).limit(Math.min(limit, 200));
  return rows.map(toRecord);
}
