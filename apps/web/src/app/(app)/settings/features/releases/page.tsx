import { ReleaseDefaultsForm } from "@/components/settings/feature-defaults";
import { getSession } from "@/lib/auth";
import { getWorkspaceSettings } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ReleaseSettingsPage() {
  const session = await getSession();
  if (!session) return null;
  const settings = await getWorkspaceSettings();
  return (
    <section className="px-8 py-8">
      <h1 className="text-lg font-medium">Releases</h1>
      <p className="mb-6 mt-1 max-w-xl text-xs text-muted-foreground">New releases use this status. Marking a release released moves its issues when their workflow allows it.</p>
      {session.user.role === "admin" ? <ReleaseDefaultsForm defaults={settings.releaseDefaults} /> : <p className="text-sm">New releases start as {settings.releaseDefaults.status}.</p>}
    </section>
  );
}
