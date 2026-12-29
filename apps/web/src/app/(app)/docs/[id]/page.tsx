import { DocChrome } from "@/components/docs/doc-chrome";
import { getSession } from "@/lib/auth";
import { suggestRelations } from "@/lib/relations";
import { RBAC_RANK } from "@cline/config";
import { effectiveDocRole, filterVisibleDocLinks, getBoardData, getDocById, getPreferences, listDocComments, listDocLinks, listDocPermissions, listReleases, listVisibleTree, loadYjsSnapshot, type DocRecord, type FolderRecord } from "@cline/db";
import { formatDisplayName } from "@cline/helpers/display-name";
import { renderDocumentHtml, snapshotMarkdownBlocks } from "@cline/helpers";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

function folderTrail(folders: FolderRecord[], folderId: string | null): { href: string; label: string }[] {
  const chain: FolderRecord[] = [];
  const seen = new Set<string>();
  let current = folderId ? folders.find((folder) => folder.id === folderId) : undefined;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    current = current.parentId ? folders.find((folder) => folder.id === current?.parentId) : undefined;
  }
  return chain.map((folder) => ({ href: `/docs?folder=${folder.id}`, label: folder.name }));
}

function pageTrail(docs: DocRecord[], parentId: string | null): { href: string; label: string }[] {
  const chain: DocRecord[] = [];
  const seen = new Set<string>();
  let current = parentId ? docs.find((doc) => doc.id === parentId) : undefined;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    current = current.parentId ? docs.find((doc) => doc.id === current?.parentId) : undefined;
  }
  return chain.map((doc) => ({ href: `/docs/${doc.id}`, label: doc.title }));
}

export default async function DocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) notFound();
  const doc = await getDocById(id);
  if (!doc || doc.kind !== "page") notFound();
  const role = await effectiveDocRole(doc.id, session.user.id);
  if (!role) notFound();
  const [comments, permissions, board, tree, preferences, links, releases] = await Promise.all([
    listDocComments(doc.id),
    listDocPermissions(doc.id),
    getBoardData(),
    listVisibleTree(session.user.id),
    getPreferences(session.user.id),
    listDocLinks(doc.id),
    listReleases(),
  ]);
  const visibleLinks = await filterVisibleDocLinks(links, session.user.id);
  const suggestions = await suggestRelations({
    userId: session.user.id,
    text: `${doc.title}\n${doc.plainText}`,
    sourceType: "doc",
    sourceId: doc.id,
    linked: links.map((link) => ({ targetType: link.targetType, targetId: link.targetId })),
  });
  const canEdit = RBAC_RANK[role] >= RBAC_RANK.editor;
  const mentions = [
    ...board.members.map((member) => ({ id: member.id, label: formatDisplayName(member, preferences.displayNameMode), kind: "person" as const })),
    ...tree.docs.map((page) => ({ id: page.id, label: page.title, kind: "doc" as const })),
    ...board.issues.slice(0, 40).map((issue) => ({ id: issue.id, label: `${issue.teamKey ?? "CLN"}-${issue.number} ${issue.title}`, kind: "issue" as const })),
  ];
  const updated = new Date(doc.updatedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const snapshot = await loadYjsSnapshot(doc.id);
  const initialHtml = renderDocumentHtml(snapshot ? snapshotMarkdownBlocks(snapshot) : null, doc.plainText);
  return (
    <DocChrome
      docId={doc.id}
      title={doc.title}
      icon={doc.icon}
      plainText={doc.plainText}
      initialHtml={initialHtml}
      visibility={doc.visibility}
      restricted={doc.restricted}
      updatedLabel={updated}
      trail={[...folderTrail(tree.folders, doc.folderId), ...pageTrail(tree.docs, doc.parentId)]}
      comments={comments}
      permissions={permissions}
      members={board.members}
      mentions={mentions}
      canComment={RBAC_RANK[role] >= RBAC_RANK.commenter}
      canEdit={canEdit}
      canOwn={role === "owner" || session.user.role === "admin"}
      folderId={doc.folderId}
      properties={doc.properties}
      links={visibleLinks}
      pages={tree.docs.map((page) => ({ id: page.id, title: page.title || "Untitled" }))}
      projects={board.projects.map((project) => ({ id: project.id, name: project.name }))}
      releases={releases.map((release) => ({ id: release.id, name: release.version && release.version !== release.name ? `${release.name} ${release.version}` : release.name }))}
      suggestions={suggestions}
    />
  );
}
