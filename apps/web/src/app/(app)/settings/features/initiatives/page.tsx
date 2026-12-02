import { InitiativeDefaultsForm } from "@/components/settings/feature-defaults";
import { getSession } from "@/lib/auth";
import { getWorkspaceSettings } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function InitiativeSettingsPage() {
  const session = await getSession();
  if (!session) return null;
  const settings = await getWorkspaceSettings();
  return <InitiativeDefaultsForm defaults={settings.initiativeDefaults} readOnly={session.user.role !== "admin"} />;
}
