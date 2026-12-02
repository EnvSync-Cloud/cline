import { getEnv, type WorkflowState } from "@cline/config";
import { applyExternalStateTransition, getIssueByNumber } from "@cline/db";
import { verifyHmacSha256 } from "@cline/helpers";
import { recordAudit } from "./fanout.js";

type GitHubPayload = {
  action?: string;
  ref?: string;
  ref_type?: string;
  pull_request?: {
    title?: string;
    body?: string | null;
    merged?: boolean;
    head?: { ref?: string };
  };
};

export async function verifyGitHubSignature(payload: string | Buffer, signature: string): Promise<boolean> {
  const secret = getEnv().GITHUB_WEBHOOK_SECRET;
  if (!secret) return false;
  return verifyHmacSha256(payload, signature, secret);
}

function issueNumbers(value: string | null | undefined): number[] {
  if (!value) return [];
  return [...value.matchAll(/\bCLN-(\d+)\b/gi)].map((match) => Number(match[1])).filter((number) => Number.isInteger(number));
}

function targetState(event: string, payload: GitHubPayload): WorkflowState | null {
  if (event === "pull_request") {
    if (payload.action === "closed" && payload.pull_request?.merged) return "Done";
    if (payload.action === "closed") return "Todo";
    if (payload.action === "opened" || payload.action === "reopened" || payload.action === "ready_for_review" || payload.action === "synchronize") {
      return "In Progress";
    }
  }
  if (event === "create" && payload.ref_type === "branch") return "In Progress";
  if (event === "delete" && payload.ref_type === "branch") return "Todo";
  return null;
}

export async function syncGitHubEvent(event: string, payload: unknown): Promise<{ updated: string[] }> {
  if (event === "ping") return { updated: [] };
  const body = (payload ?? {}) as GitHubPayload;
  const state = targetState(event, body);
  if (!state) return { updated: [] };
  const numbers = new Set<number>([
    ...issueNumbers(body.pull_request?.title),
    ...issueNumbers(body.pull_request?.body),
    ...issueNumbers(body.pull_request?.head?.ref),
    ...issueNumbers(body.ref),
  ]);
  const updated: string[] = [];
  for (const number of numbers) {
    const issue = await getIssueByNumber(number);
    if (!issue) continue;
    if (event === "delete" && issue.state !== "In Progress") continue;
    if (issue.state === state) continue;
    const changed = await applyExternalStateTransition(issue.id, state);
    if (!changed) continue;
    updated.push(issue.id);
    await recordAudit({
      action: "issue.state_changed",
      entityType: "issue",
      entityId: issue.id,
      metadata: { from: issue.state, to: changed.state, source: "github", event, number },
    });
  }
  return { updated };
}
