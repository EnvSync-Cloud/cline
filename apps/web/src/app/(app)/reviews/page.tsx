import { ReviewsView, type ReviewRow } from "@/components/reviews/reviews-view";
import { getSession } from "@/lib/auth";
import { loadReviewRows } from "@/lib/reviews";
import { findUserById, getIssueById } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ tab?: string; pr?: string }> }) {
  const session = await getSession();
  if (!session) notFound();
  const { tab, pr } = await searchParams;
  const account = await findUserById(session.user.id);
  const login = account?.githubLogin?.trim().toLowerCase() ?? "";
  const loaded = login ? await loadReviewRows(session.user.id, login) : { rows: [], warning: null };
  const which = tab === "review" ? "review" : "created";
  const rows: ReviewRow[] = loaded.rows
    .filter((row) => (which === "created" ? row.roles.includes("author") : row.roles.includes("reviewer")))
    .map((row) => ({
      id: row.id,
      title: row.title,
      number: row.number,
      repo: row.repo,
      state: row.state,
      url: row.url,
      authorLogin: row.authorLogin,
      reviewerLogins: row.reviewerLogins,
      issueId: row.issueId,
      lastSyncedAt: row.lastSyncedAt,
    }));
  const selected = rows.find((row) => row.id === pr) ?? rows[0] ?? null;
  const issue = selected?.issueId ? await getIssueById(selected.issueId).catch(() => null) : null;
  return <ReviewsView tab={which} rows={rows} selected={selected} issue={issue ? { id: issue.id, title: issue.title } : null} hasLogin={Boolean(login)} warning={loaded.warning} />;
}
