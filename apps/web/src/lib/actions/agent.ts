"use server";

import { revalidatePath } from "next/cache";
import { getAgentApproval, publishReleaseNotes, setAgentApprovalStatus, upsertExternalLink, addReleaseIssues } from "@cline/db";
import { postIssueComment, workspaceGithubToken } from "@cline/integrations";
import { actor } from "../action-context";

async function applyApproval(userId: string, action: string, payload: Record<string, unknown>) {
  if (action === "link_pr") {
    const issueId = String(payload.issueId ?? "");
    const repoId = String(payload.repoId ?? "");
    const number = Number(payload.number);
    if (!issueId || !repoId || !Number.isInteger(number)) throw new Error("The link is missing a repository or an issue.");
    await upsertExternalLink({ issueId, repoId, kind: "pr", externalId: String(number), title: `${payload.fullName ?? "PR"} #${number}`, actorId: userId });
    return;
  }
  if (action === "add_release") {
    const issueId = String(payload.issueId ?? "");
    const releaseId = String(payload.releaseId ?? "");
    if (!issueId || !releaseId) throw new Error("The release attachment is incomplete.");
    await addReleaseIssues(releaseId, [issueId]);
    return;
  }
  if (action === "github_reply") {
    const token = await workspaceGithubToken();
    if (!token) throw new Error("No GitHub token is connected.");
    const fullName = String(payload.fullName ?? "");
    const number = Number(payload.number);
    const body = String(payload.body ?? "");
    const posted = await postIssueComment(token, fullName, number, body);
    if (!posted.ok) throw new Error(posted.error || "GitHub did not accept the comment.");
    return;
  }
  if (action === "publish_notes") {
    const releaseId = String(payload.releaseId ?? "");
    if (!releaseId) throw new Error("The release is missing.");
    await publishReleaseNotes(releaseId, userId);
    return;
  }
  throw new Error("That action is not one an agent can ask for.");
}

export async function decideAgentApprovalAction(id: string, decision: "approved" | "rejected") {
  const user = await actor();
  const pending = await getAgentApproval(user.id, id);
  if (!pending) throw new Error("That confirmation is not yours.");
  if (pending.status !== "pending") throw new Error("That confirmation was already resolved.");
  if (decision === "rejected") {
    await setAgentApprovalStatus(user.id, id, "rejected");
    revalidatePath("/", "layout");
    return;
  }
  await applyApproval(user.id, pending.action, pending.payload);
  const saved = await setAgentApprovalStatus(user.id, id, "approved");
  if (!saved) throw new Error("That confirmation was already resolved.");
  revalidatePath("/", "layout");
}
