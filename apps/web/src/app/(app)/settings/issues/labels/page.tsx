import { LabelManager } from "@/components/settings/label-manager";
import { getSession } from "@/lib/auth";
import { listLabels } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function LabelsSettingsPage() {
  const session = await getSession();
  if (!session) return null;
  const labels = await listLabels({ scope: "issue", includeArchived: true });
  return (
    <section>
      <h1 className="text-lg font-medium">Labels</h1>
      <p className="mb-6 mt-1 text-xs text-muted-foreground">Workspace labels can be used on any issue. Groups nest in the tree.</p>
      <LabelManager labels={labels} />
    </section>
  );
}
