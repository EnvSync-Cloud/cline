import { LabelManager } from "@/components/settings/label-manager";
import { getSession } from "@/lib/auth";
import { listLabels } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ProjectLabelsPage() {
  const session = await getSession();
  if (!session) return null;
  const labels = await listLabels({ scope: "project", includeArchived: true });
  return (
    <section className="px-8 py-8">
      <h1 className="text-lg font-medium">Project labels</h1>
      <p className="mb-6 mt-1 text-xs text-muted-foreground">These labels attach to projects. Issue labels stay on the issue label page.</p>
      <LabelManager labels={labels} scope="project" />
    </section>
  );
}
