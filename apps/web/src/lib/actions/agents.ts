"use server";

import { actor } from "@/lib/action-context";
import { delegateIssue, listAssignableAgents, undelegateIssue } from "@cline/db";

export async function listAssignableAgentsAction() {
  await actor();
  const apps = await listAssignableAgents();
  return apps.map((app) => ({ id: app.id, name: app.name }));
}

export async function setIssueDelegateAction(issueId: string, appId: string | null) {
  const user = await actor();
  if (appId) return delegateIssue({ issueId, appId, actorId: user.id, actorIsAgent: false });
  return undelegateIssue({ issueId, actorId: user.id, actorIsAgent: false });
}
