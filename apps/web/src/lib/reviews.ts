import { listExternalLinks, type ExternalLinkRecord } from "@cline/db";
import { searchPullsForLogin, userGithubToken, workspaceGithubToken, type RemotePull } from "@cline/integrations";

export type ReviewSource = {
  id: string;
  title: string;
  number: string;
  repo: string;
  state: "open" | "draft" | "merged" | "closed";
  url: string | null;
  authorLogin: string | null;
  reviewerLogins: string[];
  roles: Array<"author" | "reviewer">;
  issueId: string | null;
  lastSyncedAt: string | null;
};

const cache = new Map<string, { at: number; pulls: RemotePull[] }>();
const TTL_MS = 3 * 60 * 1000;

export function clearReviewCache(userId: string) {
  cache.delete(userId);
}

function rolesFor(link: ExternalLinkRecord, login: string): Array<"author" | "reviewer"> {
  const roles: Array<"author" | "reviewer"> = [];
  if (link.authorLogin?.toLowerCase() === login) roles.push("author");
  if (link.reviewerLogins.some((reviewer) => reviewer.toLowerCase() === login)) roles.push("reviewer");
  return roles;
}

function fromLink(link: ExternalLinkRecord, login: string): ReviewSource | null {
  const roles = rolesFor(link, login);
  if (roles.length === 0) return null;
  return {
    id: link.id,
    title: link.title || `#${link.externalId}`,
    number: link.externalId,
    repo: link.repoFullName,
    state: link.state,
    url: link.url,
    authorLogin: link.authorLogin,
    reviewerLogins: link.reviewerLogins,
    roles,
    issueId: link.issueId,
    lastSyncedAt: link.lastSyncedAt,
  };
}

export async function loadReviewRows(userId: string, login: string): Promise<{ rows: ReviewSource[]; warning: string | null }> {
  const name = login.trim().toLowerCase();
  const links = (await listExternalLinks()).filter((link) => link.kind === "pr");
  let pulls: RemotePull[] = [];
  let warning: string | null = null;
  const token = (await userGithubToken(userId)) ?? (await workspaceGithubToken());
  if (!token) {
    if (name) warning = "Connect a GitHub token to include pull requests that are not linked to an issue yet.";
  } else if (name) {
    const hit = cache.get(userId);
    if (hit && Date.now() - hit.at < TTL_MS) pulls = hit.pulls;
    else {
      const result = await searchPullsForLogin(token, name);
      if (result.ok) {
        pulls = result.data;
        cache.set(userId, { at: Date.now(), pulls });
      } else warning = result.error;
    }
  }
  const byKey = new Map<string, ExternalLinkRecord>();
  for (const link of links) {
    const key = `${link.repoFullName.toLowerCase()}#${link.externalId}`;
    if (!byKey.has(key)) byKey.set(key, link);
  }
  const seen = new Set<string>();
  const rows: ReviewSource[] = [];
  for (const pull of pulls) {
    const key = `${pull.repo.toLowerCase()}#${pull.number}`;
    seen.add(key);
    const link = byKey.get(key);
    const linkRoles = link ? rolesFor(link, name) : [];
    rows.push({
      id: link?.id ?? `gh:${pull.repo}#${pull.number}`,
      title: pull.title,
      number: pull.number,
      repo: pull.repo,
      state: pull.state,
      url: pull.url,
      authorLogin: pull.authorLogin ?? link?.authorLogin ?? null,
      reviewerLogins: [...new Set([...(link?.reviewerLogins ?? []), ...pull.reviewerLogins])],
      roles: [...new Set([...pull.roles, ...linkRoles])],
      issueId: link?.issueId ?? null,
      lastSyncedAt: link?.lastSyncedAt ?? null,
    });
  }
  for (const link of links) {
    const key = `${link.repoFullName.toLowerCase()}#${link.externalId}`;
    if (seen.has(key)) continue;
    const row = fromLink(link, name);
    if (row) rows.push(row);
  }
  return { rows, warning };
}
