import { SettingsNav } from "@/components/settings/settings-nav";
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
    <div className="flex h-screen min-h-0 overflow-hidden bg-surface-base">
      <SettingsNav isAdmin={session?.user.role === "admin"} teams={teams} />
      <main className="m-2 ml-0 min-w-0 flex-1 overflow-y-auto rounded-lg border border-white/[0.06] bg-surface-panel shadow-[0_1px_2px_rgba(0,0,0,0.3)]">{children}</main>
    </div>
  );
}
