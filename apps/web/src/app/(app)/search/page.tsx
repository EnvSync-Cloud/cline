import { getSession } from "@/lib/auth";
import { formatSearchTime, issueMeta, searchHitHref } from "@/lib/palette-search";
import { searchCatalog, searchWorkspace, type CatalogHit, type SearchHit } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

const CATALOG_LABEL: Record<CatalogHit["kind"], string> = {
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
  const issues = hits.filter((hit) => hit.kind === "issue");
  const docs = hits.filter((hit) => hit.kind === "doc");
  const empty = text && issues.length === 0 && docs.length === 0 && catalog.length === 0;
  return (
    <section className="mx-auto w-full max-w-3xl px-6 py-8">
      <h1 className="text-sm font-medium">Search</h1>
      <form className="mt-4" action="/search">
        <input
          name="q"
          autoFocus
          defaultValue={q}
          placeholder="Search issues and docs"
          className="h-9 w-full rounded-md border border-border bg-card px-3 text-sm text-foreground"
        />
      </form>
      <div className="mt-6 flex flex-col gap-6">
        {empty ? <p className="text-sm text-muted-foreground">No matches.</p> : null}
        <HitGroup title="Issues" rows={issues.map((hit) => issueRow(hit))} />
        <HitGroup title="Docs" rows={docs.map((hit) => docRow(hit))} />
        {catalog.length > 0 ? (
          <section>
            <h2 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">More</h2>
            <ul className="mt-2 flex flex-col gap-2">
              {catalog.map((hit) => (
                <li key={`${hit.kind}-${hit.id}`} className="rounded-md border border-border px-3 py-2">
                  <Link href={hit.href} className="flex items-baseline gap-2 text-sm hover:underline">
                    <span className="font-mono text-[11px] text-muted-foreground">{CATALOG_LABEL[hit.kind]}</span>
                    <span>{hit.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </section>
  );
}

function issueRow(hit: SearchHit) {
  return {
    key: hit.id,
    href: searchHitHref(hit),
    hint: hit.key || "Issue",
    title: hit.title,
    meta: issueMeta(hit.status, hit.priority),
    snippet: hit.snippet,
  };
}

function docRow(hit: SearchHit) {
  return {
    key: hit.id,
    href: searchHitHref(hit),
    hint: hit.folder || "Doc",
    title: hit.title,
    meta: formatSearchTime(hit.updatedAt),
    snippet: hit.snippet,
  };
}

function HitGroup({ title, rows }: { title: string; rows: { key: string; href: string; hint: string; title: string; meta: string; snippet: string }[] }) {
  if (rows.length === 0) return null;
  return (
    <section>
      <h2 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{title}</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row.key} className="rounded-md border border-border bg-card px-3 py-2">
            <Link href={row.href} className="flex items-baseline gap-2 text-sm text-foreground hover:underline">
              <span className="min-w-0 max-w-[40%] shrink truncate font-mono text-[11px] text-muted-foreground" title={row.hint}>
                {row.hint}
              </span>
              <span className="min-w-0 flex-1 truncate">{row.title}</span>
              {row.meta ? <span className="shrink-0 text-[11px] text-muted-foreground">{row.meta}</span> : null}
            </Link>
            {row.snippet ? <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{row.snippet}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
