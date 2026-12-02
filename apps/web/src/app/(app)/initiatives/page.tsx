import { InitiativeList } from "@/components/initiatives/initiative-board";
import { getSession } from "@/lib/auth";
import { listInitiatives } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function InitiativesPage() {
  const session = await getSession();
  if (!session) return null;
  const initiatives = await listInitiatives();
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">Initiatives</h1>
      </header>
      <InitiativeList initiatives={initiatives} />
    </section>
  );
}
