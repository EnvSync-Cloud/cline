import { RoadmapManager } from "@/components/settings/roadmap-manager";
import { getSession } from "@/lib/auth";
import { getPublicRoadmap, listProjects } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function RoadmapSettingsPage() {
  const session = await getSession();
  if (!session) return null;
  const [roadmap, projects] = await Promise.all([getPublicRoadmap(), listProjects()]);
  return (
    <RoadmapManager
      roadmap={roadmap}
      projects={projects.map((project) => ({
        id: project.id,
        name: project.name,
        icon: project.icon,
        color: project.color,
        publicOnRoadmap: project.publicOnRoadmap,
      }))}
      isAdmin={session.user.role === "admin"}
    />
  );
}
