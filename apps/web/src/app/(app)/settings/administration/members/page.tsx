import { MembersPanel } from "@/components/settings/members-panel";
import { getSession } from "@/lib/auth";
import { listInviteLinks, listMembers, listOpenInvites, listTeams } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function MembersPage() {
  const session = await getSession();
  const [members, invites, links, teams] = await Promise.all([listMembers(), listOpenInvites(), listInviteLinks(), listTeams()]);
  const pending = invites
    .filter((invite) => !invite.revokedAt)
    .map((invite) => ({
      id: invite.id,
      email: invite.email,
      role: invite.role,
      expiresAt: invite.expiresAt.toISOString(),
    }));
  return (
    <MembersPanel
      members={members}
      invites={pending}
      links={links}
      teams={teams.map((team) => ({ id: team.id, name: team.name, key: team.key }))}
      actorId={session?.user.id ?? ""}
    />
  );
}
