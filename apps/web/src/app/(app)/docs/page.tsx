import { listPages } from "@cline/db";
import Link from "next/link";
import { NewDocButton } from "@/components/docs/new-doc-button";

export const dynamic = "force-dynamic";

export default async function DocsPage() {
  const docs = await listPages();
  return (
    <section className="mx-auto w-full max-w-3xl px-6 py-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-sm font-medium">Docs</h1>
          <p className="mt-1 text-xs text-muted-foreground">BlockSuite documents for this workspace.</p>
        </div>
        <NewDocButton />
      </div>
      <ul className="divide-y divide-border rounded-md border border-border">
        {docs.length === 0 ? <li className="px-4 py-6 text-sm text-muted-foreground">No documents yet.</li> : null}
        {docs.map((doc) => (
          <li key={doc.id}>
            <Link href={`/docs/${doc.id}`} className="flex items-center justify-between px-4 py-3 text-sm hover:bg-accent">
              <span>{doc.title}</span>
              <span className="text-xs text-muted-foreground">{doc.visibility}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
