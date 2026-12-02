import { createIssueComment, getDb, users } from "@cline/db";
import { asc } from "drizzle-orm";
import { createIssueFromExternal } from "./shared.js";

export { createIssueFromExternal };

export async function recordInboxSafe(issueId: string, body: string): Promise<void> {
  const [user] = await getDb().select({ id: users.id }).from(users).orderBy(asc(users.createdAt)).limit(1);
  if (!user) return;
  await createIssueComment({ issueId, authorId: user.id, body: body.slice(0, 8000) });
}
