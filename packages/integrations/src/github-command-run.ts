import { displayIssueKey } from "@cline/config/constants";
import {
  addReleaseIssues,
  findReleaseByRef,
  getIssueById,
  getIssueByKey,
  linkIssues as relateIssues,
  listExternalLinksForTarget,
  listIssueDocMentions,
  removeExternalLink,
  upsertExternalLink,
  type BoardIssue,
} from "@cline/db";
import { answerGithubAsk } from "./github-ask.js";
import { GITHUB_COMMAND_HELP, parseGithubCommand, type GithubCommand } from "./github-commands.js";

export type GithubCommandTarget = {
  repoId: string;
  fullName: string;
  number: number;
  kind: "pr" | "issue";
  url: string | null;
  title: string;
  state: "open" | "merged" | "closed" | "draft";
  privateRepo: boolean;
  origin: string;
};

async function issueFromRef(ref: string): Promise<BoardIssue | null> {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref)) return getIssueById(ref);
  return getIssueByKey(ref);
}

async function linkedIssues(target: GithubCommandTarget): Promise<BoardIssue[]> {
  const links = await listExternalLinksForTarget(target.repoId, target.kind, String(target.number));
  const issues: BoardIssue[] = [];
  for (const link of links) {
    const issue = await getIssueById(link.issueId);
    if (issue && !issue.trashedAt) issues.push(issue);
  }
  return issues;
}

function subject(target: GithubCommandTarget): string {
  return target.kind === "pr" ? "pull request" : "issue";
}

async function run(target: GithubCommandTarget, command: GithubCommand): Promise<string> {
  if (command.name === "help") return GITHUB_COMMAND_HELP;
  if (command.name === "usage") return command.text;
  if (command.name === "ask") return answerGithubAsk(command.prompt, target);
  if (command.name === "link" || command.name === "unlink") {
    const issue = await issueFromRef(command.ref);
    if (!issue || issue.trashedAt) return `No Cline issue matches ${command.ref}.`;
    const key = displayIssueKey(issue);
    if (command.name === "unlink") {
      const removed = await removeExternalLink({ issueId: issue.id, repoId: target.repoId, kind: target.kind, externalId: String(target.number) });
      return removed ? `Unlinked ${key}.` : `${key} is not linked here.`;
    }
    const result = await upsertExternalLink({
      issueId: issue.id,
      repoId: target.repoId,
      kind: target.kind,
      externalId: String(target.number),
      url: target.url,
      title: target.title,
      state: target.state,
    });
    return result.created ? `Linked ${key}.` : `${key} is already linked.`;
  }
  if (command.name === "status") {
    const issues = await linkedIssues(target);
    if (issues.length === 0) return `This ${subject(target)} is not linked. Use /link CLN-123.`;
    return issues
      .map((issue) =>
        [
          `${displayIssueKey(issue)} ${issue.title}`,
          `State: ${issue.workflowStateName || issue.state}`,
          `Assignee: ${issue.assigneeName || issue.assigneeEmail || "none"}`,
          `Cycle: ${issue.cycleName || "none"}`,
          `Release: ${issue.releaseName || "none"}`,
        ].join("\n"),
      )
      .join("\n\n");
  }
  if (command.name === "release") {
    const release = await findReleaseByRef(command.version);
    if (!release) return `No release matches ${command.version}.`;
    const issues = await linkedIssues(target);
    if (issues.length === 0) return "Link a Cline issue before adding it to a release.";
    await addReleaseIssues(release.id, issues.map((issue) => issue.id));
    const keys = issues.map((issue) => displayIssueKey(issue)).join(", ");
    return `Added ${keys} to ${release.name}${release.version ? ` ${release.version}` : ""}.`;
  }
  if (command.name === "relate") {
    const other = await issueFromRef(command.ref);
    if (!other || other.trashedAt) return `No Cline issue matches ${command.ref}.`;
    const issues = await linkedIssues(target);
    if (issues.length === 0) return `Link this ${subject(target)} before relating it.`;
    const lines: string[] = [];
    for (const issue of issues) {
      const key = displayIssueKey(issue);
      const otherKey = displayIssueKey(other);
      if (issue.id === other.id) {
        lines.push(`${key} cannot relate to itself.`);
        continue;
      }
      try {
        if (command.relation === "blocked_by") await relateIssues({ issueId: other.id, relatedIssueId: issue.id, type: "blocks" });
        else await relateIssues({ issueId: issue.id, relatedIssueId: other.id, type: command.relation });
        lines.push(`Related ${key} to ${otherKey} (${command.relation.replaceAll("_", " ")}).`);
      } catch (error) {
        lines.push(error instanceof Error ? error.message : "Could not relate those issues.");
      }
    }
    return lines.join("\n");
  }
  const issues = await linkedIssues(target);
  if (issues.length === 0) return "Link a Cline issue to see its documents.";
  const lines: string[] = [];
  for (const issue of issues) {
    const docs = await listIssueDocMentions(issue.id);
    const visible = docs.filter((doc) => !doc.restricted && (target.privateRepo || doc.visibility === "public"));
    const hidden = docs.length - visible.length;
    lines.push(displayIssueKey(issue));
    if (visible.length === 0 && hidden === 0) lines.push("No related documents.");
    for (const doc of visible) lines.push(`- ${doc.title} (${target.origin}${doc.href})`);
    if (hidden > 0) lines.push(`${hidden} more ${hidden === 1 ? "document is" : "documents are"} only visible in Cline.`);
  }
  return lines.join("\n");
}

/** Returns the reply text for a slash comment, or null when the comment is not a command. */
export async function handleGithubCommand(target: GithubCommandTarget, body: string | null | undefined): Promise<string | null> {
  const command = parseGithubCommand(body);
  if (!command) return null;
  try {
    return await run(target, command);
  } catch (error) {
    return error instanceof Error ? error.message : "Could not run that command.";
  }
}
