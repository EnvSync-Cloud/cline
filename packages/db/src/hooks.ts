import { getPubSub, workspaceChannel } from "@cline/cache";

export type IssueMutationOrigin = "user" | "github";

export type WorkspaceEvent = { type: "issue.updated" | "doc.deleted" | "doc.moved" | "doc.updated"; id: string };

/** Tell open web clients that a document or issue changed. Redis is optional. */
export async function publishWorkspace(event: WorkspaceEvent): Promise<void> {
  try {
    const pubsub = await getPubSub();
    await pubsub.publish(workspaceChannel(), JSON.stringify(event));
  } catch {
    // A missing Redis keeps writes working. Clients refresh on the next event.
  }
}

type IssueHook = (issueId: string, origin: IssueMutationOrigin) => Promise<void>;
type ProjectHook = (event: { projectId: string; type: "project.status_changed" | "project.update_created"; actorId?: string | null }) => Promise<void>;
type Flusher = (notificationIds: string[]) => Promise<void>;

const issueHooks: IssueHook[] = [];
let projectHook: ProjectHook | null = null;
let flusher: Flusher | null = null;

export function registerIssueMutationHook(fn: IssueHook): void {
  issueHooks.push(fn);
}

export function registerProjectEventHook(fn: ProjectHook): void {
  projectHook = fn;
}

export function registerDeliveryFlusher(fn: Flusher): void {
  flusher = fn;
}

export async function emitIssueMutation(issueId: string, origin: IssueMutationOrigin): Promise<void> {
  void publishWorkspace({ type: "issue.updated", id: issueId });
  for (const hook of issueHooks) {
    try {
      await hook(issueId, origin);
    } catch (error) {
      console.error("[sync] issue hook failed", error instanceof Error ? error.message : error);
    }
  }
}

export async function emitProjectEvent(event: { projectId: string; type: "project.status_changed" | "project.update_created"; actorId?: string | null }): Promise<void> {
  if (!projectHook) return;
  try {
    await projectHook(event);
  } catch (error) {
    console.error("[discord] project hook failed", error instanceof Error ? error.message : error);
  }
}

export type MentionScan = {
  issueId: string;
  body: string;
  actorId: string | null;
  source: "comment" | "description";
  commentId?: string | null;
  authorAppId?: string | null;
};

export type AgentDomainEvent = {
  type: "issue.delegated" | "issue.mentioned" | "issue.undelegated";
  issueId: string;
  appId: string;
  actorId: string | null;
  commentId?: string | null;
};

export type AgentCommentEvent = {
  commentId: string;
  issueId: string;
  authorId: string | null;
  appId: string;
  kind: string;
};

type MentionHook = (event: MentionScan) => Promise<void>;
type AgentHook = (event: AgentDomainEvent) => Promise<void>;
type AgentCommentHook = (event: AgentCommentEvent) => Promise<void>;

let mentionHook: MentionHook | null = null;
let agentHook: AgentHook | null = null;
let agentCommentHook: AgentCommentHook | null = null;

export function registerMentionScan(fn: MentionHook): void {
  mentionHook = fn;
}

export function registerAgentEvent(fn: AgentHook): void {
  agentHook = fn;
}

export function registerAgentComment(fn: AgentCommentHook): void {
  agentCommentHook = fn;
}

export async function emitMentionScan(event: MentionScan): Promise<void> {
  if (!mentionHook || event.authorAppId) return;
  if (!event.body.includes("@")) return;
  try {
    await mentionHook(event);
  } catch (error) {
    console.error("[agent] mention hook failed", error instanceof Error ? error.message : error);
  }
}

export async function emitAgentEvent(event: AgentDomainEvent): Promise<void> {
  if (!agentHook) return;
  try {
    await agentHook(event);
  } catch (error) {
    console.error("[agent] event hook failed", error instanceof Error ? error.message : error);
  }
}

export async function emitAgentComment(event: AgentCommentEvent): Promise<void> {
  if (!agentCommentHook) return;
  try {
    await agentCommentHook(event);
  } catch (error) {
    console.error("[agent] comment hook failed", error instanceof Error ? error.message : error);
  }
}

export async function flushDeliveries(notificationIds: string[]): Promise<void> {
  if (!flusher || notificationIds.length === 0) return;
  try {
    await flusher(notificationIds);
  } catch (error) {
    console.error("[notify] flush failed", error instanceof Error ? error.message : error);
  }
}
