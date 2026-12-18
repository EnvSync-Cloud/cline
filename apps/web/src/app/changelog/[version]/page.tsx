import { changelogBlocks, getPublishedRelease } from "@cline/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ version: string }> }): Promise<Metadata> {
  const version = decodeURIComponent((await params).version);
  const release = await getPublishedRelease(version);
  return { title: release ? `${release.name} ${release.version}` : "Changelog" };
}

function ItemText({ text, label, href }: { text: string; label: string | null; href: string | null }) {
  if (!label || !href || !text.includes(label)) return <>{text}</>;
  const [before, after] = text.split(label);
  return (
    <>
      {before}
      <a href={href} className="underline">
        {label}
      </a>
      {after}
    </>
  );
}

export default async function ChangelogVersionPage({ params }: { params: Promise<{ version: string }> }) {
  const version = decodeURIComponent((await params).version);
  const release = await getPublishedRelease(version);
  if (!release) notFound();
  const blocks = changelogBlocks(release.notes);
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-16">
      <p className="text-xs text-muted-foreground">
        <Link href="/changelog" className="hover:underline">
          Changelog
        </Link>
      </p>
      <h1 className="mt-3 text-3xl font-medium tracking-tight">
        {release.name} <span className="text-muted-foreground">{release.version}</span>
      </h1>
      <p className="mt-2 text-xs text-muted-foreground">{release.publishedAt.slice(0, 10)}</p>
      <div className="mt-8 flex flex-col gap-2 text-sm leading-relaxed">
        {blocks.length === 0 ? <p className="text-muted-foreground">No notes.</p> : null}
        {blocks.map((block, index) => {
          if (block.type === "heading") {
            return (
              <h2 key={index} className="mt-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {block.text}
              </h2>
            );
          }
          if (block.type === "item") {
            return (
              <p key={index} className="pl-4">
                <ItemText text={block.text} label={block.label} href={block.href} />
              </p>
            );
          }
          return <p key={index}>{block.text}</p>;
        })}
      </div>
    </main>
  );
}
