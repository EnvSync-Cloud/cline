import { clineLinkMarker } from "@cline/config";

type GithubResult<T> = { ok: true; data: T } | { ok: false; skipped?: string; error: string };

async function gh<T>(token: string, path: string, init?: RequestInit): Promise<GithubResult<T>> {
  if (!token) return { ok: false, skipped: "GitHub is not configured", error: "GitHub is not configured" };
  try {
    const response = await fetch(`https://api.github.com${path}`, {
      ...init,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "user-agent": "cline",
        "x-github-api-version": "2022-11-28",
        ...(init?.headers ?? {}),
      },
    });
    if (response.status === 204) return { ok: true, data: null as T };
    const text = await response.text();
    const data = text ? (JSON.parse(text) as T) : (null as T);
    if (!response.ok) {
      const message = typeof data === "object" && data && "message" in data ? String((data as { message: unknown }).message) : text.slice(0, 180);
      return { ok: false, error: `GitHub ${response.status}: ${message}` };
    }
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "GitHub request failed" };
  }
}

export type RemoteRepo = { fullName: string; defaultBranch: string; private: boolean };

export async function listRemoteRepos(token: string): Promise<GithubResult<RemoteRepo[]>> {
  const result = await gh<Array<{ full_name?: string; default_branch?: string; private?: boolean }>>(token, "/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member");
  if (!result.ok) return result;
  const repos = (result.data ?? [])
    .filter((repo) => repo.full_name)
    .map((repo) => ({ fullName: repo.full_name as string, defaultBranch: repo.default_branch || "main", private: Boolean(repo.private) }));
  return { ok: true, data: repos };
}

export async function listRemoteIssues(token: string, fullName: string): Promise<GithubResult<Array<Record<string, unknown>>>> {
  const result = await gh<Array<Record<string, unknown>>>(token, `/repos/${fullName}/issues?state=all&per_page=50&sort=updated`);
  if (!result.ok) return result;
  return { ok: true, data: (result.data ?? []).filter((issue) => !issue.pull_request) };
}

export async function updateRemoteIssue(token: string, fullName: string, number: number, patch: { title?: string; body?: string; state?: "open" | "closed" }): Promise<GithubResult<unknown>> {
  return gh(token, `/repos/${fullName}/issues/${number}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export async function createRepoWebhook(token: string, fullName: string, url: string, secret: string): Promise<GithubResult<{ id?: number }>> {
  return gh(token, `/repos/${fullName}/hooks`, {
    method: "POST",
    body: JSON.stringify({
      name: "web",
      active: true,
      events: ["create", "push", "pull_request", "pull_request_review", "issues", "issue_comment"],
      config: { url, content_type: "json", secret, insecure_ssl: "0" },
    }),
  });
}

export async function upsertLinkComment(input: {
  token: string;
  fullName: string;
  number: number;
  issueKey: string;
  url: string;
  state: string;
  commentId?: string | null;
}): Promise<GithubResult<{ id: string }>> {
  const marker = clineLinkMarker(input.issueKey);
  const body = `${marker}\nLinked to Cline task ${input.issueKey} — ${input.url}\n\nState: ${input.state}`;
  if (input.commentId) {
    const updated = await gh<{ id?: number }>(input.token, `/repos/${input.fullName}/issues/comments/${input.commentId}`, {
      method: "PATCH",
      body: JSON.stringify({ body }),
    });
    if (updated.ok && updated.data?.id) return { ok: true, data: { id: String(updated.data.id) } };
  }
  const existing = await gh<Array<{ id?: number; body?: string }>>(input.token, `/repos/${input.fullName}/issues/${input.number}/comments?per_page=100`);
  if (existing.ok) {
    const found = (existing.data ?? []).find((comment) => comment.body?.includes(marker) && comment.id);
    if (found?.id) {
      const updated = await gh<{ id?: number }>(input.token, `/repos/${input.fullName}/issues/comments/${found.id}`, {
        method: "PATCH",
        body: JSON.stringify({ body }),
      });
      if (updated.ok) return { ok: true, data: { id: String(found.id) } };
      return updated.ok ? { ok: true, data: { id: String(found.id) } } : updated;
    }
  }
  const created = await gh<{ id?: number }>(input.token, `/repos/${input.fullName}/issues/${input.number}/comments`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
  if (!created.ok) return created;
  if (!created.data?.id) return { ok: false, error: "GitHub did not return a comment id" };
  return { ok: true, data: { id: String(created.data.id) } };
}

export async function createRemoteTag(token: string, fullName: string, tag: string, sha: string): Promise<GithubResult<unknown>> {
  const created = await gh(token, `/repos/${fullName}/git/refs`, {
    method: "POST",
    body: JSON.stringify({ ref: `refs/tags/${tag}`, sha }),
  });
  if (!created.ok && created.error.includes("422")) return { ok: true, data: { exists: true } };
  return created;
}

export async function createRemoteRelease(token: string, fullName: string, input: { tag: string; name: string; body: string; sha?: string | null }): Promise<GithubResult<unknown>> {
  return gh(token, `/repos/${fullName}/releases`, {
    method: "POST",
    body: JSON.stringify({ tag_name: input.tag, name: input.name, body: input.body, target_commitish: input.sha || undefined }),
  });
}

export async function defaultBranchSha(token: string, fullName: string, branch: string): Promise<GithubResult<string>> {
  const ref = await gh<{ object?: { sha?: string } }>(token, `/repos/${fullName}/git/ref/heads/${encodeURIComponent(branch)}`);
  if (!ref.ok) return ref;
  if (!ref.data?.object?.sha) return { ok: false, error: "GitHub did not return a commit" };
  return { ok: true, data: ref.data.object.sha };
}
