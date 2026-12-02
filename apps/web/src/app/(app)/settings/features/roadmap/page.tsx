import { RoadmapManager } from "@/components/settings/roadmap-manager";
import { getSession } from "@/lib/auth";
import { getPublicRoadmap, listRoadmapFlags } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function RoadmapSettingsPage() {
  const session = await getSession();
  if (!session) return null;
  const [roadmap, flags] = await Promise.all([getPublicRoadmap(), listRoadmapFlags()]);
  return <RoadmapManager roadmap={roadmap} flags={flags} isAdmin={session.user.role === "admin"} />;
}
