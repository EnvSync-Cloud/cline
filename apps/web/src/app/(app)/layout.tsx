import { devAuthEnabled } from "@cline/config";
import { migrate } from "@cline/db";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  let session: Awaited<ReturnType<typeof getSession>> = null;
  try {
    await migrate();
    session = await getSession();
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
  return <AppShell email={session.user.email}>{children}</AppShell>;
}
