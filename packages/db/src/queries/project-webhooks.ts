import type { ProjectWebhookEvent } from "@cline/config";
import { PROJECT_WEBHOOK_EVENTS } from "@cline/config";
import { eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { projectWebhooks } from "../schema/integrations.js";

export type ProjectWebhookRecord = {
  id: string;
  projectId: string | null;
  kind: string;
  events: ProjectWebhookEvent[];
  enabled: boolean;
  hasUrl: boolean;
};

function eventsOf(values: string[] | null): ProjectWebhookEvent[] {
  const allowed = new Set<string>(PROJECT_WEBHOOK_EVENTS);
  const next = (values ?? []).filter((value): value is ProjectWebhookEvent => allowed.has(value));
  return next.length > 0 ? next : ["project.status_changed", "project.update_created"];
}

function toRecord(row: typeof projectWebhooks.$inferSelect): ProjectWebhookRecord {
  return { id: row.id, projectId: row.projectId, kind: row.kind, events: eventsOf(row.events), enabled: row.enabled, hasUrl: Boolean(row.urlEnc) };
}

export async function listProjectWebhooks(): Promise<ProjectWebhookRecord[]> {
  const rows = await getDb().select().from(projectWebhooks);
  return rows.map(toRecord);
}

export async function getProjectWebhook(id: string) {
  const [row] = await getDb().select().from(projectWebhooks).where(eq(projectWebhooks.id, id)).limit(1);
  return row ?? null;
}

export async function saveProjectWebhook(input: { id?: string; projectId?: string | null; urlEnc: string; events?: string[]; enabled?: boolean }): Promise<ProjectWebhookRecord> {
  const events = eventsOf(input.events ?? []);
  if (input.id) {
    const [row] = await getDb()
      .update(projectWebhooks)
      .set({ projectId: input.projectId ?? null, urlEnc: input.urlEnc, events, enabled: input.enabled ?? true })
      .where(eq(projectWebhooks.id, input.id))
      .returning();
    if (!row) throw new Error("Webhook not found.");
    return toRecord(row);
  }
  const [row] = await getDb()
    .insert(projectWebhooks)
    .values({ projectId: input.projectId ?? null, urlEnc: input.urlEnc, events, enabled: input.enabled ?? true })
    .returning();
  if (!row) throw new Error("Failed to save the webhook");
  return toRecord(row);
}

export async function setProjectWebhookEnabled(id: string, enabled: boolean): Promise<void> {
  const rows = await getDb().update(projectWebhooks).set({ enabled }).where(eq(projectWebhooks.id, id)).returning({ id: projectWebhooks.id });
  if (rows.length === 0) throw new Error("Webhook not found.");
}

export async function webhooksFor(projectId: string, event: ProjectWebhookEvent) {
  const rows = await getDb().select().from(projectWebhooks).where(eq(projectWebhooks.enabled, true));
  const matches = (row: typeof projectWebhooks.$inferSelect) => eventsOf(row.events).includes(event);
  const specific = rows.filter((row) => row.projectId === projectId && matches(row));
  if (specific.length > 0) return specific;
  return rows.filter((row) => row.projectId == null && matches(row));
}
