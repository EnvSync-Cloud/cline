import { DocTemplateManager } from "@/components/settings/doc-template-manager";
import { getSession } from "@/lib/auth";
import { listDocTemplates, listTeams } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function DocumentSettingsPage() {
  const session = await getSession();
  if (!session) return null;
  const [templates, teams] = await Promise.all([listDocTemplates(), listTeams()]);
  return (
    <section>
      <h1 className="text-lg font-medium">Documents</h1>
      <p className="mb-6 mt-1 text-xs text-muted-foreground">Document templates are copied into new docs. An open document can also be saved as a template from its header.</p>
      <DocTemplateManager templates={templates} teams={teams} />
    </section>
  );
}
