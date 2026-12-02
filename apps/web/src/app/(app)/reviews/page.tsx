import { getSession } from "@/lib/auth";
import { findUserById, listOpenReviews } from "@cline/db";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ReviewsPage() {
  const session = await getSession();
  if (!session) notFound();
  const account = await findUserById(session.user.id);
  const reviews = await listOpenReviews(session.user.id);
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">Reviews</h1>
      </header>
      <div className="mx-auto flex max-w-3xl flex-col gap-3 px-6 py-6">
        <p className="text-sm text-muted-foreground">Open pull requests linked to Cline where your GitHub login is the author or a reviewer. This list does not review or approve code.</p>
        {account?.githubLogin ? <p className="text-xs text-muted-foreground">GitHub login: {account.githubLogin}</p> : <Link href="/settings/integrations/github" className="text-sm underline">Set your GitHub login to see reviews.</Link>}
        <ul className="flex flex-col gap-2">
          {reviews.length === 0 ? <li className="text-sm text-muted-foreground">No open linked pull requests.</li> : null}
          {reviews.map((review) => (
            <li key={review.id} className="rounded-md border border-border px-3 py-2 text-sm">
              <p>
                {review.title || review.externalId} · {review.state}
              </p>
              <p className="text-xs text-muted-foreground">
                {review.repoFullName}
                {review.url ? (
                  <>
                    {" "}
                    ·{" "}
                    <a href={review.url} className="underline" target="_blank" rel="noreferrer">
                      GitHub
                    </a>
                  </>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
