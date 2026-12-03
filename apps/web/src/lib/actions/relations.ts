"use server";

import { linkIssues, unlinkIssues } from "@cline/db";
import type { RelationType } from "@cline/config/constants";
import { revalidatePath } from "next/cache";
import { actorId, audit } from "../action-context";

function refresh() {
  revalidatePath("/");
  revalidatePath("/issues", "layout");
}

export async function linkIssuesAction(input: { issueId: string; relatedIssueId: string; type: RelationType }) {
  const userId = await actorId();
  await linkIssues({ ...input, actorId: userId });
  await audit("issue.relation_added", "issue", input.issueId, { relatedIssueId: input.relatedIssueId, type: input.type });
  refresh();
}

export async function unlinkIssuesAction(issueId: string, relationId: string) {
  const userId = await actorId();
  await unlinkIssues({ id: relationId, actorId: userId });
  await audit("issue.relation_removed", "issue", issueId, { relationId });
  refresh();
}
