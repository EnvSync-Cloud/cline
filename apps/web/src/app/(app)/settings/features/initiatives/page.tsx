import { InitiativeDefaultsForm } from "@/components/settings/feature-defaults";
import { getSession } from "@/lib/auth";
import { getWorkspaceSettings } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function InitiativeSettingsPage() {
  const session = await getSession();
  if (!session) return null;
  const settings = await getWorkspaceSettings();
  return (
    <section className="px-8 py-8">
      <h1 className="text-lg font-medium">Initiatives</h1>
      <p className="mb-6 mt-1 max-w-xl text-xs text-muted-foreground">New initiatives start with these status and health values. Nesting stops at five levels.</p>
      {session.user.role === "admin" ? <InitiativeDefaultsForm defaults={settings.initiativeDefaults} /> : <p className="text-sm">Status {settings.initiativeDefaults.status}, health {settings.initiativeDefaults.health}.</p>}
    </section>
  );
}
