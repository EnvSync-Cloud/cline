import { ReviewsView, type ReviewRow } from "@/components/reviews/reviews-view";
import { getSession } from "@/lib/auth";
import { findUserById, getIssueById, listExternalLinks } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ tab?: string; pr?: string }> }) {
  const session = await getSession();
  if (!session) notFound();
  const { tab, pr } = await searchParams;
  const account = await findUserById(session.user.id);
  const login = account?.githubLogin?.trim().toLowerCase() ?? "";
  const links = login ? (await listExternalLinks()).filter((link) => link.kind === "pr") : [];
  const which = tab === "review" ? "review" : "created";
  const rows: ReviewRow[] = links
    .filter((link) => (which === "created" ? link.authorLogin?.toLowerCase() === login : link.reviewerLogins.some((reviewer) => reviewer.toLowerCase() === login)))
    .map((link) => ({
      id: link.id,
      title: link.title || link.externalId,
      number: link.externalId,
      repo: link.repoFullName,
      state: link.state,
      url: link.url,
      authorLogin: link.authorLogin,
      reviewerLogins: link.reviewerLogins,
      issueId: link.issueId,
      lastSyncedAt: link.lastSyncedAt,
    }));
  const selected = rows.find((row) => row.id === pr) ?? rows[0] ?? null;
  const issue = selected ? await getIssueById(selected.issueId).catch(() => null) : null;
  return <ReviewsView tab={which} rows={rows} selected={selected} issue={issue ? { id: issue.id, title: issue.title } : null} hasLogin={Boolean(login)} />;
}
