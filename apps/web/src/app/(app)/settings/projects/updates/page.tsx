import { DiscordUpdates } from "@/components/settings/discord-updates";
import { getSession } from "@/lib/auth";
import { listProjectWebhooks, listProjects } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ProjectUpdatesSettingsPage() {
  const session = await getSession();
  if (!session) notFound();
  const [hooks, projects] = await Promise.all([listProjectWebhooks(), listProjects()]);
  return <DiscordUpdates hooks={hooks} projects={projects.map((project) => ({ id: project.id, name: project.name }))} isAdmin={session.user.role === "admin"} />;
}
