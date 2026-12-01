import { DocTree } from "@/components/docs/doc-tree";
import { FolderAccess } from "@/components/docs/folder-access";
import { getSession } from "@/lib/auth";
import { getBoardData, listFolderPermissions, listVisibleTree } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function DocsPage({ searchParams }: { searchParams: Promise<{ folder?: string }> }) {
  const session = await getSession();
  if (!session) return null;
  const { folder: folderId } = await searchParams;
  const [tree, board] = await Promise.all([listVisibleTree(session.user.id), getBoardData()]);
  const folder = folderId ? tree.folders.find((item) => item.id === folderId) : undefined;
  const permissions = folder ? await listFolderPermissions(folder.id) : [];
  const canOwnFolder = Boolean(folder) && (session.user.role === "admin" || permissions.some((permission) => permission.userId === session.user.id && permission.role === "owner"));
  return (
    <section className="mx-auto w-full max-w-3xl px-6 py-8">
      <h1 className="text-sm font-medium">Docs</h1>
      <p className="mt-1 mb-6 text-xs text-muted-foreground">Folders and nested pages. Drag the handle to reorder siblings.</p>
      {folder && canOwnFolder ? (
        <FolderAccess folderId={folder.id} name={folder.name} restricted={folder.restricted} permissions={permissions} members={board.members} />
      ) : null}
      <DocTree docs={tree.docs} folders={tree.folders} />
    </section>
  );
}
