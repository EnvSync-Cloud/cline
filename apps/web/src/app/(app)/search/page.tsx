import { getSession } from "@/lib/auth";
import { searchWorkspace } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const session = await getSession();
  const hits = session && q.trim() ? await searchWorkspace(q, session.user.id) : [];
  return (
    <section className="mx-auto w-full max-w-3xl px-6 py-8">
      <h1 className="text-sm font-medium">Search</h1>
      <form className="mt-4" action="/search">
        <input
          name="q"
          autoFocus
          defaultValue={q}
          placeholder="Search docs and issues"
          className="h-9 w-full rounded-md border border-border bg-card px-3 text-sm"
        />
      </form>
      <ul className="mt-6 flex flex-col gap-3">
        {q.trim() && hits.length === 0 ? <li className="text-sm text-muted-foreground">No matches.</li> : null}
        {hits.map((hit) => (
          <li key={`${hit.kind}-${hit.id}`} className="rounded-md border border-border px-3 py-2">
            <Link href={hit.kind === "doc" ? `/docs/${hit.id}` : `/?issue=${hit.id}`} className="flex items-baseline gap-2 text-sm hover:underline">
              {hit.key ? <span className="font-mono text-[11px] text-muted-foreground">{hit.key}</span> : null}
              <span>{hit.title}</span>
            </Link>
            {hit.snippet ? <p className="mt-1 text-xs text-muted-foreground">{hit.snippet}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
