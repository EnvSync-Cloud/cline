import { InitiativesHome } from "@/components/initiatives/initiatives-home";
import { listInitiatives, listMembers } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function InitiativesPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { new: create } = await searchParams;
  const [initiatives, members] = await Promise.all([listInitiatives(), listMembers()]);
  return (
    <InitiativesHome
      initiatives={initiatives}
      openCreate={create === "1"}
      members={members
        .filter((member) => member.status === "active")
        .map((member) => ({ id: member.id, name: member.name, email: member.email, avatarUrl: member.avatarUrl }))}
    />
  );
}
