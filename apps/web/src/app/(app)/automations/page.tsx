import { AutomationToggles } from "@/components/automations/automation-toggles";
import { getSession } from "@/lib/auth";
import { getWorkspaceSettings, listProjectWebhooks, listRepos } from "@cline/db";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AutomationsPage() {
  const session = await getSession();
  if (!session) notFound();
  const [settings, hooks, repos] = await Promise.all([getWorkspaceSettings(), listProjectWebhooks(), listRepos()]);
  const enabledHooks = hooks.filter((hook) => hook.enabled && hook.hasUrl).length;
  const syncing = repos.filter((repo) => repo.syncEnabled).length;
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">Automations</h1>
      </header>
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-6 py-6">
        <AutomationToggles branchAutoLink={settings.branchAutoLink} repoSyncEnabled={settings.repoSyncEnabled} isAdmin={session.user.role === "admin"} />
        <article className="rounded-md border border-border px-3 py-3 text-sm">
          <p>Discord project hooks</p>
          <p className="text-xs text-muted-foreground">{enabledHooks} enabled. Fires on project status changes and project updates.</p>
          <Link href="/settings/projects/updates" className="mt-2 inline-flex text-xs underline">
            Configure
          </Link>
        </article>
        <p className="text-xs text-muted-foreground">
          {syncing} of {repos.length} repos have sync enabled.{" "}
          <Link href="/settings/integrations/github" className="underline">
            GitHub settings
          </Link>
        </p>
      </div>
    </section>
  );
}
