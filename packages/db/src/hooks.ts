export type IssueMutationOrigin = "user" | "github";

type IssueHook = (issueId: string, origin: IssueMutationOrigin) => Promise<void>;
type ProjectHook = (event: { projectId: string; type: "project.status_changed" | "project.update_created"; actorId?: string | null }) => Promise<void>;
type Flusher = (notificationIds: string[]) => Promise<void>;

let issueHook: IssueHook | null = null;
let projectHook: ProjectHook | null = null;
let flusher: Flusher | null = null;

export function registerIssueMutationHook(fn: IssueHook): void {
  issueHook = fn;
}

export function registerProjectEventHook(fn: ProjectHook): void {
  projectHook = fn;
}

export function registerDeliveryFlusher(fn: Flusher): void {
  flusher = fn;
}

export async function emitIssueMutation(issueId: string, origin: IssueMutationOrigin): Promise<void> {
  if (!issueHook) return;
  try {
    await issueHook(issueId, origin);
  } catch (error) {
    console.error("[sync] issue hook failed", error instanceof Error ? error.message : error);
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

export async function flushDeliveries(notificationIds: string[]): Promise<void> {
  if (!flusher || notificationIds.length === 0) return;
  try {
    await flusher(notificationIds);
  } catch (error) {
    console.error("[notify] flush failed", error instanceof Error ? error.message : error);
  }
}
