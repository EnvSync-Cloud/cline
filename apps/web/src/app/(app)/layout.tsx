import { getAccountSession } from "@/lib/auth";
import { AppShell } from "@/components/shell/app-shell";
import { devAuthEnabled } from "@cline/config";
import { getWorkspaceSettings, listTeamTree, migrate } from "@cline/db";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  let session: Awaited<ReturnType<typeof getAccountSession>> = null;
  let settings: Awaited<ReturnType<typeof getWorkspaceSettings>> | null = null;
  let teams: Awaited<ReturnType<typeof listTeamTree>> = [];
  try {
    await migrate();
    session = await getAccountSession();
    if (session && session.user.status === "active") {
      settings = await getWorkspaceSettings();
      teams = await listTeamTree({ id: session.user.id, role: session.user.role });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Database unavailable";
    return (
      <main className="mx-auto max-w-lg px-6 py-16 text-sm text-muted-foreground">
        <h1 className="mb-2 text-base text-foreground">Cline cannot reach Postgres</h1>
        <p>{message}</p>
        <p className="mt-3">Set DATABASE_URL and run `pnpm db:migrate`.</p>
      </main>
    );
  }
  if (session && session.user.status !== "active") redirect("/suspended");
  if (!session) {
    if (devAuthEnabled()) redirect("/api/auth/dev");
    redirect("/login");
  }
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <AppShell
        email={session.user.email}
        name={session.user.name}
        userId={session.user.id}
        role={session.user.role}
        workspaceName={settings?.name ?? "Cline"}
        logoUrl={settings?.logoMediaId ? `/api/media/${settings.logoMediaId}` : null}
        teams={teams}
      >
        {children}
      </AppShell>
    </Suspense>
  );
}
