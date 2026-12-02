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
    <section className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-10 py-16">
      <p className="text-xs font-medium uppercase tracking-wide text-primary">Documents</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Pick a page</h1>
      <p className="mt-3 max-w-md text-sm text-muted-foreground">Pages stay in the list on the left. Open one, or add a page from that list. Drag a handle to reorder siblings.</p>
      {folder && canOwnFolder ? (
        <div className="mt-8">
          <FolderAccess folderId={folder.id} name={folder.name} restricted={folder.restricted} permissions={permissions} members={board.members} />
        </div>
      ) : null}
    </section>
  );
}
