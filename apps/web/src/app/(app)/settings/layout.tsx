import { SettingsFrame } from "@/components/settings/settings-frame";
import { getSession } from "@/lib/auth";
import { listTeamTree, type TeamTreeNode } from "@cline/db";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  const tree = session ? await listTeamTree({ id: session.user.id, role: session.user.role }).catch(() => []) : [];
  const flat: TeamTreeNode[] = [];
  const walk = (nodes: TeamTreeNode[]) => nodes.forEach((node) => (flat.push(node), walk(node.children)));
  walk(tree);
  const teams = flat.filter((team) => !("archivedAt" in team && team.archivedAt)).map((team) => ({ id: team.id, key: team.key, name: team.name, color: team.color }));
  return (
    <SettingsFrame isAdmin={session?.user.role === "admin"} teams={teams}>
      {children}
    </SettingsFrame>
  );
}
