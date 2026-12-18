import { listPublishedReleases } from "@cline/db";
import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Changelog" };

export default async function ChangelogPage() {
  const releases = await listPublishedReleases();
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-medium tracking-tight">Changelog</h1>
      {releases.length === 0 ? <p className="mt-6 text-sm text-muted-foreground">No published releases.</p> : null}
      <ul className="mt-8 flex flex-col">
        {releases.map((release) => (
          <li key={release.id} className="border-b border-border py-4">
            <Link href={`/changelog/${encodeURIComponent(release.version)}`} className="text-base hover:underline">
              {release.name}
              {release.version ? ` ${release.version}` : ""}
            </Link>
            <p className="mt-1 text-xs text-muted-foreground">{release.publishedAt.slice(0, 10)}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
