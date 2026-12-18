import { getSession } from "@/lib/auth";
import { searchCatalog, searchWorkspace, type CatalogHit, type SearchHit } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<SearchHit["kind"] | CatalogHit["kind"], string> = {
  doc: "Document",
  issue: "Issue",
  project: "Project",
  initiative: "Initiative",
  release: "Release",
  member: "Member",
};

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const session = await getSession();
  const text = q.trim();
  const [hits, catalog] = session && text ? await Promise.all([searchWorkspace(text, session.user.id), searchCatalog(text)]) : [[], []];
  const rows = [
    ...hits.map((hit) => ({
      key: `${hit.kind}-${hit.id}`,
      href: hit.kind === "doc" ? `/docs/${hit.id}` : `/?issue=${hit.id}`,
      title: hit.title,
      hint: hit.key || KIND_LABEL[hit.kind],
      snippet: hit.snippet,
    })),
    ...catalog.map((hit) => ({
      key: `${hit.kind}-${hit.id}`,
      href: hit.href,
      title: hit.title,
      hint: KIND_LABEL[hit.kind],
      snippet: "",
    })),
  ];
  return (
    <section className="mx-auto w-full max-w-3xl px-6 py-8">
      <h1 className="text-sm font-medium">Search</h1>
      <form className="mt-4" action="/search">
        <input
          name="q"
          autoFocus
          defaultValue={q}
          placeholder="Search the workspace"
          className="h-9 w-full rounded-md border border-border bg-card px-3 text-sm"
        />
      </form>
      <ul className="mt-6 flex flex-col gap-3">
        {text && rows.length === 0 ? <li className="text-sm text-muted-foreground">No matches.</li> : null}
        {rows.map((row) => (
          <li key={row.key} className="rounded-md border border-border px-3 py-2">
            <Link href={row.href} className="flex items-baseline gap-2 text-sm hover:underline">
              <span className="font-mono text-[11px] text-muted-foreground">{row.hint}</span>
              <span>{row.title}</span>
            </Link>
            {row.snippet ? <p className="mt-1 text-xs text-muted-foreground">{row.snippet}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
