import { BlockSuiteWrapper } from "@/components/editor/blocksuite-wrapper";
import { DocReview } from "@/components/docs/doc-review";
import { DocTitle } from "@/components/docs/doc-title";
import { getSession } from "@/lib/auth";
import { RBAC_RANK } from "@cline/config";
import { effectiveDocRole, getBoardData, getDocById, listDocComments, listDocPermissions } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function DocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) notFound();
  const doc = await getDocById(id);
  if (!doc || doc.kind !== "page") notFound();
  const role = await effectiveDocRole(doc.id, session.user.id);
  if (!role) notFound();
  const [comments, permissions, board] = await Promise.all([
    listDocComments(doc.id),
    listDocPermissions(doc.id),
    getBoardData(),
  ]);
  const canEdit = RBAC_RANK[role] >= RBAC_RANK.editor;
  return (
    <section className="flex min-h-screen">
      <div className="min-w-0 flex-1">
        <div className="border-b border-border px-6 py-4">
          <DocTitle id={doc.id} initial={doc.title} readOnly={!canEdit} />
        </div>
        <div className="px-6 py-4">
          <BlockSuiteWrapper docId={doc.id} ownerType="doc" ownerId={doc.id} readOnly={!canEdit} />
        </div>
      </div>
      <DocReview
        docId={doc.id}
        comments={comments}
        permissions={permissions}
        members={board.members}
        restricted={doc.restricted}
        visibility={doc.visibility}
        canComment={RBAC_RANK[role] >= RBAC_RANK.commenter}
        canEdit={canEdit}
        canOwn={role === "owner" || session.user.role === "admin"}
      />
    </section>
  );
}
