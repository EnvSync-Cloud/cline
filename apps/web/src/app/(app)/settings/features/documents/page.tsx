import { DocTemplateManager } from "@/components/settings/doc-template-manager";
import { getSession } from "@/lib/auth";
import { listDocTemplates, listTeams } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function DocumentSettingsPage() {
  const session = await getSession();
  if (!session) return null;
  const [templates, teams] = await Promise.all([listDocTemplates(), listTeams()]);
  return <DocTemplateManager templates={templates} teams={teams} />;
}
