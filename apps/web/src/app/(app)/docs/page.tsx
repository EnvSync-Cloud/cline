import { FolderAccess } from "@/components/docs/folder-access";
import { NewDocButton } from "@/components/docs/doc-tree";
import { getSession } from "@/lib/auth";
import { getBoardData, listFolderPermissions, listVisibleTree } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function DocsPage({ searchParams }: { searchParams: Promise<{ folder?: string }> }) {
  const session = await getSession();
  if (!session) return null;
  const { folder: folderId } = await searchParams;
  const [tree, board] = await Promise.all([listVisibleTree(session.user.id), getBoardData()]);
  const folder = folderId ? tree.folders.find((item) => item.id === folderId) : undefined;
  const permissions = folder ? await listFolderPermissions(folder.id) : [];
  const canOwnFolder = Boolean(folder) && (session.user.role === "admin" || permissions.some((permission) => permission.userId === session.user.id && permission.role === "owner"));
  const recent = [...tree.docs].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 8);
  const childFolders = folder ? tree.folders.filter((item) => item.parentId === folder.id) : [];
  const childPages = folder ? tree.docs.filter((doc) => doc.folderId === folder.id && !doc.parentId) : [];

  return (
    <section className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-10 py-12">
      <p className="text-xs font-medium uppercase tracking-wide text-primary">Documents</p>
      {folder ? (
        <>
          <div className="mt-2 flex items-center justify-between gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">{folder.name}</h1>
            <NewDocButton folderId={folder.id} />
          </div>
          <p className="mt-3 text-sm text-muted-foreground">Pages and folders inside {folder.name}.</p>
          <div className="mt-8 flex flex-col gap-6">
            {childFolders.length > 0 ? (
              <div>
                <h2 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Folders</h2>
                <ul className="mt-2 flex flex-col">
                  {childFolders.map((item) => (
                    <li key={item.id}>
                      <Link href={`/docs?folder=${item.id}`} className="block rounded-md px-2 py-1.5 text-sm hover:bg-accent">
                        {item.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div>
              <h2 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Pages</h2>
              {childPages.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">This folder is empty.</p> : null}
              <ul className="mt-2 flex flex-col">
                {childPages.map((doc) => (
                  <li key={doc.id}>
                    <Link href={`/docs/${doc.id}`} className="block rounded-md px-2 py-1.5 text-sm hover:bg-accent">
                      {doc.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          {canOwnFolder ? (
            <div className="mt-8">
              <FolderAccess folderId={folder.id} name={folder.name} restricted={folder.restricted} permissions={permissions} members={board.members} />
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="mt-2 flex items-center justify-between gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">Recently edited</h1>
            <NewDocButton />
          </div>
          <p className="mt-3 max-w-md text-sm text-muted-foreground">Open a recent page, or start a new one. The tree on the left keeps folders and pages together.</p>
          {recent.length === 0 ? <p className="mt-8 text-sm text-muted-foreground">No pages yet.</p> : null}
          <ul className="mt-8 flex flex-col">
            {recent.map((doc) => (
              <li key={doc.id}>
                <Link href={`/docs/${doc.id}`} className="flex items-baseline justify-between gap-4 rounded-md px-2 py-2 hover:bg-accent">
                  <span className="truncate text-sm">{doc.title}</span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {new Date(doc.updatedAt).toLocaleString(undefined, { month: "short", day: "numeric" })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
