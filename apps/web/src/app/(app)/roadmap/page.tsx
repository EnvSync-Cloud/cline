import { RoadmapBoard } from "@/components/roadmap/roadmap-board";
import { getSession } from "@/lib/auth";
import { getPublicRoadmap, listLabels, listRoadmapItems, listRoadmapViews, listTeams, roadmapItemVisible } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function RoadmapPage({
  searchParams,
}: {
  searchParams: Promise<{ layout?: string; view?: string; team?: string; project?: string; initiative?: string; label?: string }>;
}) {
  const session = await getSession();
  if (!session) notFound();
  const query = await searchParams;
  const layout = query.layout === "timeline" || query.layout === "list" ? query.layout : "columns";
  const filters = {
    teamId: query.team || null,
    projectId: query.project || null,
    initiativeId: query.initiative || null,
    labelId: query.label || null,
  };
  const [items, views, roadmap, teams, labels] = await Promise.all([
    listRoadmapItems(),
    listRoadmapViews(),
    getPublicRoadmap(),
    listTeams(),
    listLabels({ scope: "issue" }),
  ]);
  return (
    <RoadmapBoard
      items={items.filter((item) => roadmapItemVisible(item, filters))}
      views={views}
      roadmap={{ slug: roadmap.slug, title: roadmap.title, published: roadmap.published }}
      layout={layout}
      viewId={query.view || ""}
      filters={filters}
      teams={teams.map((team) => ({ id: team.id, name: team.name, key: team.key }))}
      projects={items.filter((item) => item.kind === "project").map((item) => ({ id: item.id, name: item.title }))}
      initiatives={items.filter((item) => item.kind === "initiative").map((item) => ({ id: item.id, name: item.title }))}
      labels={labels.map((label) => ({ id: label.id, name: label.name }))}
    />
  );
}
