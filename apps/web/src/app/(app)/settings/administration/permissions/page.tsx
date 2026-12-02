import { PermissionsPanel } from "@/components/settings/permissions-panel";
import { listMembers } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function PermissionsPage() {
  const members = await listMembers();
  const admins = members
    .filter((member) => member.role === "admin" && member.status !== "removed")
    .map((member) => ({ id: member.id, email: member.email, name: member.name, role: member.role, status: member.status }));
  return <PermissionsPanel admins={admins} />;
}
