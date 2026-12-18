"use server";

import type { ExternalLinkState } from "@cline/config";
import { getIssueByKey, saveRepo, upsertExternalLink } from "@cline/db";
import { revalidatePath } from "next/cache";
import { actorId, audit } from "../action-context";
import { clearReviewCache } from "../reviews";

export async function linkReviewAction(input: {
  repo: string;
  number: string;
  title: string;
  url?: string | null;
  state?: ExternalLinkState;
  authorLogin?: string | null;
  issueKey: string;
}) {
  const userId = await actorId();
  const issue = await getIssueByKey(input.issueKey.trim());
  if (!issue) throw new Error("No issue matches that key.");
  const repo = await saveRepo({ fullName: input.repo.trim(), syncEnabled: false });
  await upsertExternalLink({
    issueId: issue.id,
    repoId: repo.id,
    kind: "pr",
    externalId: input.number,
    url: input.url ?? null,
    title: input.title,
    state: input.state ?? "open",
    authorLogin: input.authorLogin ?? null,
    actorId: userId,
  });
  clearReviewCache(userId);
  await audit("github.pr_linked", "issue", issue.id, { repo: repo.fullName, number: input.number });
  revalidatePath("/reviews");
  return { issueId: issue.id, title: issue.title };
}
