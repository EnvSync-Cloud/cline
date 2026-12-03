import { DocumentsIndex, type DocumentRow } from "@/components/docs/documents-index";
import { FolderAccess } from "@/components/docs/folder-access";
import { NewDocButton } from "@/components/docs/doc-tree";
import { Crumb, CrumbSep, TopBar } from "@/components/linear/chrome";
import { getSession } from "@/lib/auth";
import { getBoardData, getDb, listDocsByScope, listFolderPermissions, listProjects, listTeams, listVisibleTree } from "@cline/db";
import Link from "next/link";

async function sharedDocIds(userId: string): Promise<Set<string>> {
  try {
    const rows = await getDb().query.docPermissions.findMany({ where: (table, { eq }) => eq(table.userId, userId) });
    return new Set(rows.map((row) => row.docId).filter((id): id is string => Boolean(id)));
  } catch {
    return new Set();
  }
}

export const dynamic = "force-dynamic";

export default async function DocsPage({ searchParams }: { searchParams: Promise<{ folder?: string; tab?: string }> }) {
  const session = await getSession();
  if (!session) return null;
  const { folder: folderId, tab } = await searchParams;
  if (!folderId) {
    const [tree, scoped, projects, teams, shared] = await Promise.all([listVisibleTree(session.user.id), listDocsByScope({}), listProjects(), listTeams(), sharedDocIds(session.user.id)]);
    const scopedById = new Map(scoped.map((doc) => [doc.id, doc]));
    const projectById = new Map(projects.map((project) => [project.id, project]));
    const teamById = new Map(teams.map((team) => [team.id, team]));
    const which = tab === "mine" ? "mine" : tab === "shared" ? "shared" : "recent";
    const rows: DocumentRow[] = tree.docs
      .filter((doc) => (which === "mine" ? doc.ownerId === session.user.id : which === "shared" ? doc.ownerId !== session.user.id && shared.has(doc.id) : true))
      .map((doc) => {
        const project = doc.projectId ? projectById.get(doc.projectId) : undefined;
        const team = doc.teamId ? teamById.get(doc.teamId) : undefined;
        return {
          id: doc.id,
          title: doc.title,
          icon: doc.icon,
          updatedAt: doc.updatedAt,
          createdAt: scopedById.get(doc.id)?.createdAt ?? null,
          projectId: doc.projectId,
          projectName: project?.name ?? null,
          projectColor: project?.color ?? null,
          projectIcon: project?.icon ?? null,
          teamId: doc.teamId ?? null,
          teamName: team?.name ?? null,
          teamColor: team?.color ?? null,
          teamKey: team?.key ?? null,
        };
      });
    return <DocumentsIndex tab={which} docs={rows} teams={teams.map((team) => ({ id: team.id, name: team.name, key: team.key, color: team.color }))} />;
  }
  const [tree, board] = await Promise.all([listVisibleTree(session.user.id), getBoardData()]);
  const folder = folderId ? tree.folders.find((item) => item.id === folderId) : undefined;
  const permissions = folder ? await listFolderPermissions(folder.id) : [];
  const canOwnFolder = Boolean(folder) && (session.user.role === "admin" || permissions.some((permission) => permission.userId === session.user.id && permission.role === "owner"));
  const byName = (left: string, right: string) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
  const childFolders = folder ? tree.folders.filter((item) => item.parentId === folder.id).sort((a, b) => byName(a.name, b.name)) : [];
  const childPages = folder ? tree.docs.filter((doc) => doc.folderId === folder.id && !doc.parentId).sort((a, b) => byName(a.title, b.title)) : [];

  return (
    <section className="flex min-h-full flex-col text-[13px]">
      <TopBar actions={folder ? <NewDocButton folderId={folder.id} /> : undefined}>
        <Crumb href="/docs">Documents</Crumb>
        {folder ? (
          <>
            <CrumbSep />
            <Crumb current>{folder.name}</Crumb>
          </>
        ) : null}
      </TopBar>
      <div className="mx-auto flex w-full max-w-3xl flex-col px-10 py-10">
      {folder ? (
        <>
          <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{folder.name}</h1>
          <div className="mt-8 flex flex-col gap-6">
            {childFolders.length > 0 ? (
              <div>
                <h2 className="text-[13px] font-medium text-muted-foreground">Folders</h2>
                <ul className="mt-2 flex flex-col">
                  {childFolders.map((item) => (
                    <li key={item.id}>
                      <Link href={`/docs?folder=${item.id}`} className="block rounded-md px-2 py-1.5 text-[13px] hover:bg-accent">
                        {item.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div>
              <h2 className="text-[13px] font-medium text-muted-foreground">Documents</h2>
              {childPages.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">This folder is empty.</p> : null}
              <ul className="mt-2 flex flex-col">
                {childPages.map((doc) => (
                  <li key={doc.id}>
                    <Link href={`/docs/${doc.id}`} className="block rounded-md px-2 py-1.5 text-[13px] hover:bg-accent">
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
        <p className="text-muted-foreground">This folder does not exist or you do not have access.</p>
      )}
      </div>
    </section>
  );
}
