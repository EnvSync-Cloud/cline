import { WorkspaceForm } from "@/components/settings/workspace-form";
import { getWorkspaceSettings } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function WorkspaceSettingsPage() {
  const settings = await getWorkspaceSettings();
  const logoUrl = settings.logoMediaId ? `/api/media/${settings.logoMediaId}` : null;
  return <WorkspaceForm settings={settings} logoUrl={logoUrl} />;
}
