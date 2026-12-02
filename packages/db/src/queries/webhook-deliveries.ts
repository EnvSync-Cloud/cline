import { WEBHOOK_RETRY_LIMIT } from "@cline/config";
import { and, asc, desc, eq, lte, or, isNull } from "drizzle-orm";
import { getDb } from "../client.js";
import { oauthApps, webhookDeliveries } from "../schema/oauth.js";
import { noteUsageSoon } from "./usage.js";

export type WebhookDeliveryView = {
  id: string;
  appId: string;
  appName: string;
  event: string;
  status: "pending" | "delivered" | "failed";
  attempts: number;
  responseCode: number | null;
  lastError: string | null;
  nextAttemptAt: string | null;
  createdAt: string;
};

const BACKOFF_SECONDS = [30, 120, 600, 3600, 21600];

function view(row: {
  id: string;
  appId: string;
  appName: string;
  event: string;
  status: "pending" | "delivered" | "failed";
  attempts: number;
  responseCode: number | null;
  lastError: string | null;
  nextAttemptAt: Date | null;
  createdAt: Date;
}): WebhookDeliveryView {
  return {
    ...row,
    nextAttemptAt: row.nextAttemptAt ? row.nextAttemptAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function enqueueWebhookDelivery(input: { appId: string; event: string; payload: unknown }): Promise<string> {
  const [row] = await getDb()
    .insert(webhookDeliveries)
    .values({
      appId: input.appId,
      event: input.event,
      payload: input.payload as object,
      status: "pending",
      attempts: 0,
      nextAttemptAt: new Date(),
    })
    .returning({ id: webhookDeliveries.id });
  if (!row) throw new Error("Failed to queue the webhook");
  noteUsageSoon("webhook_events", payloadActor(input.payload));
  return row.id;
}

function payloadActor(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const actorId = (payload as { actorId?: unknown }).actorId;
  return typeof actorId === "string" ? actorId : null;
}

export async function getWebhookDelivery(id: string) {
  const [row] = await getDb().select().from(webhookDeliveries).where(eq(webhookDeliveries.id, id)).limit(1);
  return row ?? null;
}

export async function listWebhookDeliveries(filter: { appId?: string; limit?: number } = {}): Promise<WebhookDeliveryView[]> {
  const limit = Math.min(filter.limit ?? 50, 100);
  const rows = await getDb()
    .select({
      id: webhookDeliveries.id,
      appId: webhookDeliveries.appId,
      appName: oauthApps.name,
      event: webhookDeliveries.event,
      status: webhookDeliveries.status,
      attempts: webhookDeliveries.attempts,
      responseCode: webhookDeliveries.responseCode,
      lastError: webhookDeliveries.lastError,
      nextAttemptAt: webhookDeliveries.nextAttemptAt,
      createdAt: webhookDeliveries.createdAt,
    })
    .from(webhookDeliveries)
    .innerJoin(oauthApps, eq(webhookDeliveries.appId, oauthApps.id))
    .where(filter.appId ? eq(webhookDeliveries.appId, filter.appId) : undefined)
    .orderBy(desc(webhookDeliveries.createdAt))
    .limit(limit);
  return rows.map(view);
}

export async function listDueWebhookDeliveries(now = new Date(), limit = 20) {
  return getDb()
    .select()
    .from(webhookDeliveries)
    .where(and(eq(webhookDeliveries.status, "pending"), or(isNull(webhookDeliveries.nextAttemptAt), lte(webhookDeliveries.nextAttemptAt, now))))
    .orderBy(asc(webhookDeliveries.nextAttemptAt))
    .limit(limit);
}

export async function markWebhookAttempt(id: string, result: { ok: boolean; responseCode: number | null; error: string | null }): Promise<void> {
  const [row] = await getDb().select({ attempts: webhookDeliveries.attempts }).from(webhookDeliveries).where(eq(webhookDeliveries.id, id)).limit(1);
  if (!row) return;
  const attempts = row.attempts + 1;
  if (result.ok) {
    await getDb()
      .update(webhookDeliveries)
      .set({ status: "delivered", attempts, responseCode: result.responseCode, lastError: null, nextAttemptAt: null })
      .where(eq(webhookDeliveries.id, id));
    return;
  }
  const giveUp = attempts >= WEBHOOK_RETRY_LIMIT;
  const delay = BACKOFF_SECONDS[Math.min(attempts - 1, BACKOFF_SECONDS.length - 1)] ?? 21600;
  await getDb()
    .update(webhookDeliveries)
    .set({
      status: giveUp ? "failed" : "pending",
      attempts,
      responseCode: result.responseCode,
      lastError: result.error?.slice(0, 500) ?? "Delivery failed",
      nextAttemptAt: giveUp ? null : new Date(Date.now() + delay * 1000),
    })
    .where(eq(webhookDeliveries.id, id));
}

/** Claim a pending row so cron and the broker cannot both POST the same delivery. */
export async function claimWebhookDelivery(id: string): Promise<boolean> {
  const rows = await getDb()
    .update(webhookDeliveries)
    .set({ nextAttemptAt: new Date(Date.now() + 60_000) })
    .where(and(eq(webhookDeliveries.id, id), eq(webhookDeliveries.status, "pending"), or(isNull(webhookDeliveries.nextAttemptAt), lte(webhookDeliveries.nextAttemptAt, new Date()))))
    .returning({ id: webhookDeliveries.id });
  return rows.length > 0;
}

/** Reset a failed/dead-lettered delivery so replay can send it again. */
export async function requeueWebhookDelivery(id: string): Promise<boolean> {
  const rows = await getDb()
    .update(webhookDeliveries)
    .set({ status: "pending", attempts: 0, lastError: null, nextAttemptAt: null, responseCode: null })
    .where(eq(webhookDeliveries.id, id))
    .returning({ id: webhookDeliveries.id });
  return rows.length > 0;
}

export async function failWebhookDelivery(id: string, error: string): Promise<void> {
  await getDb()
    .update(webhookDeliveries)
    .set({ status: "failed", lastError: error.slice(0, 500), nextAttemptAt: null, attempts: WEBHOOK_RETRY_LIMIT })
    .where(eq(webhookDeliveries.id, id));
}