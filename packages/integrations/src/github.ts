import { getEnv, type WorkflowState } from "@cline/config";
import { displayIssueKey } from "@cline/config/constants";
import {
  applyExternalStateTransition,
  findInboxDelivery,
  getIssueByKey,
  getIssueDetail,
  getRepoByFullName,
  getWorkspaceSettings,
  listTeams,
  notifyIssueAudience,
  recordInboxEvent,
  setExternalLinkComment,
  upsertExternalLink,
  applySyncedIssue,
  type BoardIssue,
} from "@cline/db";
import { extractIssueKeys, githubExternalKey, mapGithubIssue, verifyHmacSha256 } from "@cline/helpers";
import { handleGithubCommand } from "./github-command-run.js";
import { isBotCommandReply } from "./github-commands.js";
import { postIssueComment, upsertLinkComment } from "./github-api.js";
import { workspaceGithubToken } from "./github-auth.js";
import { recordAudit } from "./fanout.js";

type GitHubPayload = {
  action?: string;
  ref?: string;
  ref_type?: string;
  repository?: { full_name?: string; default_branch?: string; private?: boolean };
  sender?: { login?: string };
  pull_request?: {
    number?: number;
    title?: string;
    body?: string | null;
    html_url?: string;
    merged?: boolean;
    draft?: boolean;
    state?: string;
    user?: { login?: string };
    head?: { ref?: string };
  };
  issue?: {
    number?: number;
    title?: string;
    body?: string | null;
    html_url?: string;
    state?: string;
    updated_at?: string;
    pull_request?: unknown;
    user?: { login?: string };
  };
  review?: { user?: { login?: string }; state?: string };
  comment?: { body?: string | null; user?: { login?: string } };
};

export async function verifyGitHubSignature(payload: string | Buffer, signature: string, secret = getEnv().GITHUB_WEBHOOK_SECRET): Promise<boolean> {
  if (!secret) return false;
  return verifyHmacSha256(payload, signature, secret);
}

function textsOf(payload: GitHubPayload): string[] {
  return [payload.pull_request?.title, payload.pull_request?.body, payload.pull_request?.head?.ref, payload.issue?.title, payload.issue?.body, payload.comment?.body, payload.ref].filter(
    (value): value is string => Boolean(value),
  );
}

function branchOf(event: string, payload: GitHubPayload): string | null {
  if (payload.pull_request?.head?.ref) return payload.pull_request.head.ref;
  if (event === "create" && payload.ref_type === "branch" && payload.ref) return payload.ref;
  if (event === "push" && payload.ref?.startsWith("refs/heads/")) return payload.ref.slice("refs/heads/".length);
  return null;
}

function targetState(event: string, payload: GitHubPayload): WorkflowState | null {
  if (event === "pull_request") {
    if (payload.action === "closed" && payload.pull_request?.merged) return "Done";
    if (payload.action === "closed") return "Todo";
    if (payload.action === "opened" || payload.action === "reopened" || payload.action === "ready_for_review" || payload.action === "synchronize") return "In Progress";
  }
  if (event === "create" && payload.ref_type === "branch") return "In Progress";
  if (event === "delete" && payload.ref_type === "branch") return "Todo";
  return null;
}

function prState(payload: GitHubPayload): "open" | "merged" | "closed" | "draft" {
  if (payload.pull_request?.merged) return "merged";
  if (payload.pull_request?.draft) return "draft";
  if (payload.pull_request?.state === "closed" || payload.action === "closed") return "closed";
  return "open";
}

async function matchingIssues(payload: GitHubPayload): Promise<BoardIssue[]> {
  const teams = await listTeams();
  const keys = extractIssueKeys(textsOf(payload).join("\n"), teams.map((team) => team.key));
  const issues: BoardIssue[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    const issue = await getIssueByKey(key.raw);
    if (!issue || seen.has(issue.id)) continue;
    seen.add(issue.id);
    issues.push(issue);
  }
  return issues;
}

async function linkIssues(input: {
  issues: BoardIssue[];
  repoId: string;
  fullName: string;
  kind: "branch" | "pr";
  externalId: string;
  url: string | null;
  title: string;
  state: "open" | "merged" | "closed" | "draft";
  authorLogin: string | null;
  reviewerLogin?: string | null;
  deliveryId?: string | null;
  allowOutbound: boolean;
  token: string | null;
  commentNumber?: number | null;
}) {
  const linked: string[] = [];
  for (const issue of input.issues) {
    const result = await upsertExternalLink({
      issueId: issue.id,
      repoId: input.repoId,
      kind: input.kind,
      externalId: input.externalId,
      url: input.url,
      title: input.title,
      state: input.state,
      authorLogin: input.authorLogin,
      reviewerLogin: input.reviewerLogin,
    });
    const key = displayIssueKey(issue);
    if (result.created) {
      linked.push(issue.id);
      const label = input.kind === "pr" ? `PR #${input.externalId}` : `Branch \`${input.externalId}\``;
      await notifyIssueAudience({
        issueId: issue.id,
        type: input.kind === "pr" ? "pr_linked" : "branch_linked",
        title: `${label} linked to ${key}`,
        body: input.title,
        eventId: input.deliveryId ? `${input.deliveryId}:${input.kind}:${input.externalId}` : null,
        isPriority: true,
      });
    }
    if (input.allowOutbound && input.token && input.commentNumber && (input.kind === "pr" || input.kind === "branch")) {
      const comment = await upsertLinkComment({
        token: input.token,
        fullName: input.fullName,
        number: input.commentNumber,
        issueKey: key,
        url: `${getEnv().APP_ORIGIN}/issues/${key}`,
        state: input.state,
        commentId: result.link.commentId,
      });
      if (comment.ok) await setExternalLinkComment(result.link.id, comment.data.id);
      else await recordAudit({ action: "github.comment_failed", entityType: "issue", entityId: issue.id, metadata: { error: comment.error } });
    }
  }
  return linked;
}

export async function syncGitHubEvent(event: string, payload: unknown, options?: { deliveryId?: string | null; allowOutbound?: boolean }): Promise<{ updated: string[]; linked: string[]; duplicate: boolean }> {
  const deliveryId = options?.deliveryId ?? null;
  if (deliveryId) {
    const existing = await findInboxDelivery("github", deliveryId);
    if (existing) return { updated: [], linked: [], duplicate: true };
  }
  if (event === "ping") {
    await recordInboxEvent({ source: "github", eventType: event, deliveryId, payload: { ping: true } });
    return { updated: [], linked: [], duplicate: false };
  }
  const body = (payload ?? {}) as GitHubPayload;
  const fullName = body.repository?.full_name ?? "";
  const repo = fullName ? await getRepoByFullName(fullName) : null;
  const settings = await getWorkspaceSettings();
  const allowOutbound = options?.allowOutbound !== false;
  const token = allowOutbound ? await workspaceGithubToken() : null;
  const commentText = body.comment?.body ?? "";
  const source = isBotCommandReply(commentText) ? { ...body, comment: { ...body.comment, body: "" } } : body;
  const issues = await matchingIssues(source);
  const updated: string[] = [];
  const state = targetState(event, body);
  if (state) {
    for (const issue of issues) {
      if (event === "delete" && issue.state !== "In Progress") continue;
      if (issue.state === state) continue;
      const changed = await applyExternalStateTransition(issue.id, state);
      if (changed) updated.push(issue.id);
    }
  }
  const linked: string[] = [];
  let commandHandled = false;
  const commentEvent = event === "issue_comment" || event === "pull_request_review_comment";
  const commentNumber = body.issue?.number ?? body.pull_request?.number;
  if (repo && commentEvent && (body.action ?? "created") === "created" && commentNumber && !isBotCommandReply(commentText)) {
    const kind = body.pull_request || body.issue?.pull_request ? "pr" : "issue";
    try {
      const reply = await handleGithubCommand(
        {
          repoId: repo.id,
          fullName,
          number: commentNumber,
          kind,
          url: body.issue?.html_url ?? body.pull_request?.html_url ?? null,
          title: body.issue?.title || body.pull_request?.title || `${kind === "pr" ? "PR" : "Issue"} #${commentNumber}`,
          state: body.pull_request ? prState(body) : body.issue?.state === "closed" ? "closed" : "open",
          privateRepo: body.repository?.private === true,
          origin: getEnv().APP_ORIGIN.replace(/\/$/, ""),
        },
        commentText,
      );
      if (reply) {
        commandHandled = true;
        if (allowOutbound && token) {
          const posted = await postIssueComment(token, fullName, commentNumber, reply);
          if (!posted.ok) await recordAudit({ action: "github.comment_failed", entityType: "repo", entityId: repo.id, metadata: { error: posted.error } });
        }
      }
    } catch (error) {
      await recordAudit({ action: "github.comment_failed", entityType: "repo", entityId: repo.id, metadata: { error: error instanceof Error ? error.message : "command failed" } });
    }
  }
  if (!commandHandled && repo && settings.branchAutoLink && (event === "create" || event === "push" || event === "pull_request" || event === "issue_comment")) {
    const branch = branchOf(event, body);
    if (branch && event !== "pull_request") {
      linked.push(
        ...(await linkIssues({
          issues,
          repoId: repo.id,
          fullName,
          kind: "branch",
          externalId: branch,
          url: `https://github.com/${fullName}/tree/${encodeURIComponent(branch)}`,
          title: branch,
          state: "open",
          authorLogin: body.sender?.login ?? null,
          deliveryId,
          allowOutbound,
          token,
          commentNumber: null,
        })),
      );
    }
    if (event === "pull_request" && body.pull_request?.number) {
      linked.push(
        ...(await linkIssues({
          issues,
          repoId: repo.id,
          fullName,
          kind: "pr",
          externalId: String(body.pull_request.number),
          url: body.pull_request.html_url ?? null,
          title: body.pull_request.title || `PR #${body.pull_request.number}`,
          state: prState(body),
          authorLogin: body.pull_request.user?.login ?? null,
          deliveryId,
          allowOutbound,
          token,
          commentNumber: body.pull_request.number,
        })),
      );
    }
  }
  if (repo && event === "pull_request_review" && body.pull_request?.number) {
    linked.push(
      ...(await linkIssues({
        issues,
        repoId: repo.id,
        fullName,
        kind: "pr",
        externalId: String(body.pull_request.number),
        url: body.pull_request.html_url ?? null,
        title: body.pull_request.title || `PR #${body.pull_request.number}`,
        state: prState(body),
        authorLogin: body.pull_request.user?.login ?? null,
        reviewerLogin: body.review?.user?.login ?? null,
        deliveryId,
        allowOutbound,
        token,
        commentNumber: body.pull_request.number,
      })),
    );
    for (const issue of issues) {
      await notifyIssueAudience({
        issueId: issue.id,
        type: "pr_review",
        title: `Review on ${displayIssueKey(issue)}`,
        eventId: deliveryId ? `${deliveryId}:review` : null,
        isPriority: true,
      });
    }
  }
  if (repo && settings.repoSyncEnabled && repo.syncEnabled && event === "issues" && body.issue?.number && !body.issue.pull_request) {
    const mapped = mapGithubIssue(body.issue);
    if (mapped) {
      const applied = await applySyncedIssue({
        externalKey: githubExternalKey(fullName, mapped.number),
        title: mapped.title,
        description: mapped.body,
        state: mapped.state === "closed" ? "Done" : "In Progress",
        teamId: repo.teamId,
        boardId: repo.boardId,
        projectId: repo.projectId,
        githubUpdatedAt: mapped.updatedAt ? new Date(mapped.updatedAt) : null,
        eventId: deliveryId ? `${deliveryId}:gh-issue` : null,
      });
      if (!applied.skipped) updated.push(applied.issueId);
      const link = await upsertExternalLink({
        issueId: applied.issueId,
        repoId: repo.id,
        kind: "issue",
        externalId: String(mapped.number),
        url: body.issue.html_url ?? null,
        title: mapped.title,
        state: mapped.state === "closed" ? "closed" : "open",
        authorLogin: body.issue.user?.login ?? null,
      });
      if (allowOutbound && token) {
        const issue = issues.find((item) => item.id === applied.issueId) ?? (await getIssueDetail(applied.issueId))?.issue ?? null;
        if (issue) {
          const key = displayIssueKey(issue);
          const comment = await upsertLinkComment({
            token,
            fullName,
            number: mapped.number,
            issueKey: key,
            url: `${getEnv().APP_ORIGIN}/issues/${key}`,
            state: mapped.state,
            commentId: link.link.commentId,
          });
          if (comment.ok) await setExternalLinkComment(link.link.id, comment.data.id);
          else await recordAudit({ action: "github.comment_failed", entityType: "issue", entityId: applied.issueId, metadata: { error: comment.error } });
        }
      }
    }
  }
  await recordInboxEvent({
    source: "github",
    eventType: event,
    deliveryId,
    repoId: repo?.id ?? null,
    issueId: issues[0]?.id ?? null,
    payload: { action: body.action ?? null, ref: body.ref ?? null, fullName },
  });
  if (updated.length > 0) {
    await recordAudit({ action: "webhook.github", entityType: "issue", entityId: updated[0] ?? null, metadata: { event, updated: updated.length, linked: linked.length } });
  }
  return { updated, linked, duplicate: false };
}
