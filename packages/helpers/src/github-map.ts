import { WORKFLOW_STATES, type WorkflowState } from "@cline/config";

export type GithubIssueShape = {
  number: number;
  title: string;
  body: string;
  state: "open" | "closed";
  updatedAt: string | null;
};

export function githubExternalKey(fullName: string, number: number): string {
  return `gh:${fullName}#${number}`;
}

export function parseGithubExternalKey(externalKey: string | null | undefined): { fullName: string; number: number } | null {
  if (!externalKey) return null;
  const match = externalKey.match(/^gh:([^#\s]+)#(\d+)$/);
  if (!match?.[1] || !match[2]) return null;
  const number = Number(match[2]);
  if (!Number.isInteger(number) || number <= 0) return null;
  return { fullName: match[1], number };
}

export function githubStateToWorkflow(state: string | null | undefined, merged = false): WorkflowState {
  if (merged || state === "closed") return "Done";
  if (state === "open") return "In Progress";
  return "Todo";
}

export function workflowStateToGithub(state: string | null | undefined): "open" | "closed" {
  return state === "Done" ? "closed" : "open";
}

export function mapGithubIssue(fullName: string, issue: { number?: number; title?: string; body?: string | null; state?: string; updated_at?: string }): GithubIssueShape | null {
  if (!issue.number || !Number.isInteger(issue.number)) return null;
  const state = issue.state === "closed" ? "closed" : "open";
  return {
    number: issue.number,
    title: (issue.title || `GitHub issue ${issue.number}`).slice(0, 500),
    body: issue.body ?? "",
    state,
    updatedAt: issue.updated_at ?? null,
  };
}

export function clineToGithubPatch(issue: { title: string; description: string; state: string }): { title: string; body: string; state: "open" | "closed" } {
  const state = WORKFLOW_STATES.includes(issue.state as WorkflowState) ? issue.state : "Todo";
  return { title: issue.title, body: issue.description ?? "", state: workflowStateToGithub(state) };
}
