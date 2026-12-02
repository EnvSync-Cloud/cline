import { DiscordUpdates } from "@/components/settings/discord-updates";
import { getSession } from "@/lib/auth";
import { listProjectWebhooks, listProjects } from "@cline/db";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ProjectUpdatesSettingsPage() {
  const session = await getSession();
  if (!session) notFound();
  const [hooks, projects] = await Promise.all([listProjectWebhooks(), listProjects()]);
  return (
    <section className="px-8 py-8">
      <h1 className="text-lg font-medium">Project updates</h1>
      <p className="mt-2 max-w-xl text-sm text-muted-foreground">Discord receives project status changes and new project updates. A project hook overrides the workspace default. Failures are logged and do not block the update.</p>
      <div className="mt-6">
        <DiscordUpdates hooks={hooks} projects={projects.map((project) => ({ id: project.id, name: project.name }))} isAdmin={session.user.role === "admin"} />
      </div>
      <Link href="/projects" className="mt-6 inline-flex text-sm underline">
        Projects
      </Link>
    </section>
  );
}
