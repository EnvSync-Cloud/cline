import { DocCanvas } from "@/components/docs/doc-canvas";
import { DocReview } from "@/components/docs/doc-review";
import { DocTitle } from "@/components/docs/doc-title";
import { getSession } from "@/lib/auth";
import { RBAC_RANK } from "@cline/config";
import { effectiveDocRole, getBoardData, getDocById, listDocComments, listDocPermissions, listVisibleTree } from "@cline/db";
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
  const [comments, permissions, board, tree] = await Promise.all([
    listDocComments(doc.id),
    listDocPermissions(doc.id),
    getBoardData(),
    listVisibleTree(session.user.id),
  ]);
  const canEdit = RBAC_RANK[role] >= RBAC_RANK.editor;
  const mentions = [
    ...board.members.map((member) => ({ id: member.id, label: member.name || member.email, kind: "person" as const })),
    ...tree.docs.map((page) => ({ id: page.id, label: page.title, kind: "doc" as const })),
    ...board.issues.slice(0, 40).map((issue) => ({ id: issue.id, label: `${issue.teamKey ?? "CLN"}-${issue.number} ${issue.title}`, kind: "issue" as const })),
  ];
  const updated = new Date(doc.updatedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <section className="flex min-h-screen">
      <div className="min-w-0 flex-1 bg-background">
        <div className="mx-auto max-w-3xl px-8 py-10">
          <p className="text-xs text-muted-foreground">Documents{doc.folderId ? " / Folder" : ""}</p>
          <div className="mt-3">
            <DocTitle id={doc.id} initial={doc.title} icon={doc.icon} readOnly={!canEdit} />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">Last updated {updated}</p>
          <DocCanvas docId={doc.id} plainText={doc.plainText} readOnly={!canEdit} mentions={mentions} />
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
