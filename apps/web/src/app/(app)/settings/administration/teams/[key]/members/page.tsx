import { TeamMembers } from "@/components/settings/team-members";
import { listMembers, listTeamMembers } from "@cline/db";
import { TeamNotFound } from "@/components/settings/team-not-found";
import { loadTeamContext } from "@/lib/team-settings-data";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const ctx = await loadTeamContext((await params).key);
  if (!ctx) return <TeamNotFound />;
  const [members, people] = await Promise.all([listTeamMembers(ctx.team.id), listMembers()]);
  return (
    <TeamMembers
      team={ctx.lite}
      members={members}
      people={people.map((person) => ({ id: person.id, email: person.email, name: person.name, status: person.status }))}
      isAdmin={ctx.isAdmin}
    />
  );
}
