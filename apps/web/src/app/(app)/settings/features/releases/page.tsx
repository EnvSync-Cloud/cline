import { ReleaseDefaultsForm } from "@/components/settings/feature-defaults";
import { getSession } from "@/lib/auth";
import { getWorkspaceSettings } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ReleaseSettingsPage() {
  const session = await getSession();
  if (!session) return null;
  const settings = await getWorkspaceSettings();
  return <ReleaseDefaultsForm defaults={settings.releaseDefaults} readOnly={session.user.role !== "admin"} />;
}
