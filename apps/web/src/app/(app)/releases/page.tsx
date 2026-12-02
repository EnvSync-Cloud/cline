import { ReleaseList } from "@/components/releases/release-editor";
import { getSession } from "@/lib/auth";
import { getReleaseTree, listReleases } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ReleasesPage() {
  const session = await getSession();
  if (!session) return null;
  const releases = await listReleases();
  const trees = Object.fromEntries(await Promise.all(releases.map(async (release) => [release.id, await getReleaseTree(release.id)] as const)));
  return (
    <section className="min-h-screen bg-surface-base">
      <header className="flex h-12 items-center border-b border-white/[0.06] px-4">
        <h1 className="text-[13px] font-medium">Releases</h1>
      </header>
      <ReleaseList releases={releases} trees={trees} />
    </section>
  );
}
