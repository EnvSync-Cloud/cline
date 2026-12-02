import { ReleaseList } from "@/components/releases/release-editor";
import { getSession } from "@/lib/auth";
import { listReleases } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ReleasesPage() {
  const session = await getSession();
  if (!session) return null;
  const releases = await listReleases();
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">Releases</h1>
      </header>
      <ReleaseList releases={releases} />
    </section>
  );
}
