import { ReleaseEditor } from "@/components/releases/release-editor";
import { ReleaseTreeView } from "@/components/releases/release-tree";
import { getSession } from "@/lib/auth";
import { getRelease, getReleaseTree, listRepos } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ReleasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) notFound();
  const release = await getRelease(id);
  if (!release) notFound();
  const tree = await getReleaseTree(id);
  return (
    <section className="min-h-screen bg-surface-base">
      <header className="flex h-12 items-center border-b border-white/[0.06] px-4">
        <h1 className="text-[13px] font-medium">{release.name}</h1>
      </header>
      {tree ? <div className="mx-auto max-w-3xl px-6 pt-6"><ReleaseTreeView tree={tree} /></div> : null}
      <ReleaseEditor release={release} repos={(await listRepos()).map((repo) => ({ id: repo.id, fullName: repo.fullName }))} isAdmin={session.user.role === "admin"} />
    </section>
  );
}
