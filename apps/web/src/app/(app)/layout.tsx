import { PostHogProvider } from "@/components/analytics/posthog-provider";
import { getAccountSession } from "@/lib/auth";
import { MentionMembersProvider } from "@/components/mentions/mention-provider";
import { PreferencesProvider } from "@/components/providers/preferences-provider";
import { AppShell } from "@/components/shell/app-shell";
import { devAuthEnabled } from "@cline/config";
import { findUserById, getPreferences, getWorkspaceSettings, listCustomEmojis, listMembers, listOpenReviews, listTeamTree, migrate, unreadCount } from "@cline/db";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  let session: Awaited<ReturnType<typeof getAccountSession>> = null;
  let settings: Awaited<ReturnType<typeof getWorkspaceSettings>> | null = null;
  let teams: Awaited<ReturnType<typeof listTeamTree>> = [];
  let preferences: Awaited<ReturnType<typeof getPreferences>> | null = null;
  let emojis: Awaited<ReturnType<typeof listCustomEmojis>> = [];
  let mentionMembers: { id: string; name: string | null; email: string; avatarUrl: string | null }[] = [];
  let avatarUrl: string | null = null;
  let inboxUnread = 0;
  let reviewCount = 0;
  try {
    await migrate();
    session = await getAccountSession();
    if (session && session.user.status === "active") {
      const account = await findUserById(session.user.id);
      settings = await getWorkspaceSettings();
      teams = await listTeamTree({ id: session.user.id, role: session.user.role });
      preferences = await getPreferences(session.user.id);
      emojis = await listCustomEmojis();
      mentionMembers = (await listMembers()).filter((member) => member.status === "active").map((member) => ({ id: member.id, name: member.name, email: member.email, avatarUrl: member.avatarUrl }));
      avatarUrl = account?.avatarUrl ?? null;
      const [unread, reviews] = await Promise.all([unreadCount(session.user.id), listOpenReviews(session.user.id).catch(() => [])]);
      inboxUnread = unread;
      reviewCount = reviews.length;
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
      <PostHogProvider user={{ id: session.user.id, email: session.user.email, name: session.user.name }}>
      <PreferencesProvider initial={preferences ?? { userId: session.user.id, displayNameMode: "full", firstDayOfWeek: 1, defaultHomeView: "my_issues", convertEmoticons: true, commentSendKey: "cmd_enter", fontSize: "default", pointerCursors: false, underlineLinks: false, disableAnimated: false, theme: "dark", diagramStyle: "mermaid", uiState: {}, updatedAt: new Date(0).toISOString() }} emojis={emojis}>
        <MentionMembersProvider members={mentionMembers}>
        <AppShell
          email={session.user.email}
          name={session.user.name}
          avatarUrl={avatarUrl}
          userId={session.user.id}
          role={session.user.role}
          workspaceName={settings?.name ?? "Cline"}
          logoUrl={settings?.logoMediaId ? `/api/media/${settings.logoMediaId}` : null}
          teams={teams}
          inboxUnread={inboxUnread}
          reviewCount={reviewCount}
        >
          {children}
        </AppShell>
        </MentionMembersProvider>
      </PreferencesProvider>
      </PostHogProvider>
    </Suspense>
  );
}
