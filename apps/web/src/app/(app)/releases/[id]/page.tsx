import { ReleaseEditor } from "@/components/releases/release-editor";
import { getSession } from "@/lib/auth";
import { getRelease, listRepos } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ReleasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) notFound();
  const release = await getRelease(id);
  if (!release) notFound();
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">{release.name}</h1>
      </header>
      <ReleaseEditor release={release} repos={(await listRepos()).map((repo) => ({ id: repo.id, fullName: repo.fullName }))} isAdmin={session.user.role === "admin"} />
    </section>
  );
}
