import { devAuthEnabled } from "@cline/config";
import { listWorkspace, migrate } from "@cline/db";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { getSession } from "@/lib/auth";
import { Suspense } from "react";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  let session: Awaited<ReturnType<typeof getSession>> = null;
  let workspace: Awaited<ReturnType<typeof listWorkspace>> | null = null;
  try {
    await migrate();
    session = await getSession();
    if (session) workspace = await listWorkspace();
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
        teams={workspace?.teams ?? []}
        boards={workspace?.boards ?? []}
        views={workspace?.views ?? []}
        projects={workspace?.projects ?? []}
        teamCounts={workspace?.teamCounts ?? {}}
      >
        {children}
      </AppShell>
    </Suspense>
  );
}
