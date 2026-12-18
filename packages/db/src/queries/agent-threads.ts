import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../client.js";
import { agentMessages, agentThreads, type AgentContextKind } from "../schema/agent-threads.js";

export type { AgentContextKind };

export type AgentToolBadge = { label: string };

export type AgentMessageRecord = {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools: AgentToolBadge[];
  error: string;
  createdAt: string;
};

export type AgentThreadRecord = {
  id: string;
  title: string;
  contextKind: AgentContextKind;
  contextId: string;
  updatedAt: string;
  messages: AgentMessageRecord[];
};

const KINDS = new Set<AgentContextKind>(["", "issue", "doc", "release", "roadmap"]);

export function asAgentContextKind(value: string | null | undefined): AgentContextKind {
  return KINDS.has(value as AgentContextKind) ? (value as AgentContextKind) : "";
}

function badges(value: unknown): AgentToolBadge[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object" || typeof (item as { label?: unknown }).label !== "string") return [];
    return [{ label: (item as { label: string }).label.slice(0, 80) }];
  });
}

function toMessage(row: typeof agentMessages.$inferSelect): AgentMessageRecord {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    tools: badges(row.tools),
    error: row.error,
    createdAt: row.createdAt.toISOString(),
  };
}

async function messagesFor(ids: string[]): Promise<Map<string, AgentMessageRecord[]>> {
  const grouped = new Map<string, AgentMessageRecord[]>();
  if (ids.length === 0) return grouped;
  const rows = await getDb().select().from(agentMessages).where(inArray(agentMessages.threadId, ids)).orderBy(asc(agentMessages.createdAt));
  for (const row of rows) {
    const list = grouped.get(row.threadId) ?? [];
    list.push(toMessage(row));
    grouped.set(row.threadId, list);
  }
  return grouped;
}

function toThread(row: typeof agentThreads.$inferSelect, messages: AgentMessageRecord[]): AgentThreadRecord {
  return {
    id: row.id,
    title: row.title,
    contextKind: asAgentContextKind(row.contextKind),
    contextId: row.contextId,
    updatedAt: row.updatedAt.toISOString(),
    messages,
  };
}

export async function listAgentThreads(userId: string): Promise<AgentThreadRecord[]> {
  const rows = await getDb().select().from(agentThreads).where(eq(agentThreads.userId, userId)).orderBy(desc(agentThreads.updatedAt)).limit(40);
  const messages = await messagesFor(rows.map((row) => row.id));
  return rows.map((row) => toThread(row, (messages.get(row.id) ?? []).slice(-80)));
}

export async function getAgentThread(userId: string, id: string): Promise<AgentThreadRecord | null> {
  const [row] = await getDb().select().from(agentThreads).where(and(eq(agentThreads.id, id), eq(agentThreads.userId, userId))).limit(1);
  if (!row) return null;
  const messages = await messagesFor([row.id]);
  return toThread(row, messages.get(row.id) ?? []);
}

export async function findAgentThreadByContext(userId: string, kind: AgentContextKind, contextId: string): Promise<AgentThreadRecord | null> {
  if (!kind || !contextId) return null;
  const [row] = await getDb()
    .select()
    .from(agentThreads)
    .where(and(eq(agentThreads.userId, userId), eq(agentThreads.contextKind, kind), eq(agentThreads.contextId, contextId)))
    .orderBy(desc(agentThreads.updatedAt))
    .limit(1);
  if (!row) return null;
  const messages = await messagesFor([row.id]);
  return toThread(row, messages.get(row.id) ?? []);
}

export async function createAgentThread(input: {
  userId: string;
  title?: string;
  contextKind?: AgentContextKind;
  contextId?: string;
  messages?: { role: "user" | "assistant"; content: string; tools?: AgentToolBadge[] }[];
}): Promise<AgentThreadRecord> {
  const title = (input.title?.trim() || "New chat").slice(0, 80);
  const contextKind = asAgentContextKind(input.contextKind);
  const [row] = await getDb()
    .insert(agentThreads)
    .values({ userId: input.userId, title, contextKind, contextId: contextKind ? (input.contextId ?? "").slice(0, 80) : "" })
    .returning();
  if (!row) throw new Error("Could not start the conversation.");
  const seeded = (input.messages ?? []).filter((message) => message.content.trim()).slice(-80);
  if (seeded.length > 0) {
    await getDb().insert(agentMessages).values(
      seeded.map((message) => ({
        threadId: row.id,
        role: message.role,
        content: message.content.slice(0, 16_000),
        tools: (message.tools ?? []).slice(0, 12),
      })),
    );
  }
  return (await getAgentThread(input.userId, row.id)) ?? toThread(row, []);
}

export async function appendAgentMessage(input: {
  userId: string;
  threadId: string;
  role: "user" | "assistant";
  content: string;
  tools?: AgentToolBadge[];
  error?: string;
}): Promise<AgentMessageRecord | null> {
  const thread = await getAgentThread(input.userId, input.threadId);
  if (!thread) return null;
  const content = input.content.slice(0, 16_000);
  const last = thread.messages[thread.messages.length - 1];
  if (last && last.role === input.role && last.content === content && last.error === (input.error ?? "")) return last;
  const [row] = await getDb()
    .insert(agentMessages)
    .values({
      threadId: input.threadId,
      role: input.role,
      content,
      tools: (input.tools ?? []).slice(0, 12),
      error: (input.error ?? "").slice(0, 500),
    })
    .returning();
  if (!row) return null;
  const title = thread.title === "New chat" && input.role === "user" ? content.replace(/\s+/g, " ").trim().slice(0, 64) || thread.title : thread.title;
  await getDb().update(agentThreads).set({ title, updatedAt: new Date() }).where(eq(agentThreads.id, input.threadId));
  return toMessage(row);
}

export async function deleteAgentThread(userId: string, id: string): Promise<void> {
  await getDb().delete(agentThreads).where(and(eq(agentThreads.id, id), eq(agentThreads.userId, userId)));
}
