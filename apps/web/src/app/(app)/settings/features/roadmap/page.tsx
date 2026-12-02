import { RoadmapManager } from "@/components/settings/roadmap-manager";
import { getSession } from "@/lib/auth";
import { getPublicRoadmap, listRoadmapFlags } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function RoadmapSettingsPage() {
  const session = await getSession();
  if (!session) return null;
  const [roadmap, flags] = await Promise.all([getPublicRoadmap(), listRoadmapFlags()]);
  return (
    <section className="px-8 py-8">
      <h1 className="text-lg font-medium">Roadmap</h1>
      <p className="mb-6 mt-1 max-w-xl text-xs text-muted-foreground">Publish a read-only roadmap. Each project, initiative, and issue stays private until its public switch is on.</p>
      <RoadmapManager roadmap={roadmap} flags={flags} isAdmin={session.user.role === "admin"} />
    </section>
  );
}
