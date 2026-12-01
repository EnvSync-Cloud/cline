import { BlockSuiteWrapper } from "@/components/editor/blocksuite-wrapper";
import { DocTitle } from "@/components/docs/doc-title";
import { getDocById } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function DocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await getDocById(id);
  if (!doc || doc.kind !== "page") notFound();
  return (
    <section className="flex min-h-screen flex-col">
      <div className="border-b border-border px-6 py-4">
        <DocTitle id={doc.id} initial={doc.title} />
      </div>
      <div className="min-h-0 flex-1 px-6 py-4">
        <BlockSuiteWrapper docId={doc.id} ownerType="doc" ownerId={doc.id} />
      </div>
    </section>
  );
}
