import { getSession } from "@/lib/auth";
import { InviteForm } from "@/components/settings/invite-form";

export const dynamic = "force-dynamic";

export default async function InvitesPage() {
  const session = await getSession();
  return (
    <section className="mx-auto w-full max-w-lg px-6 py-8">
      <h1 className="text-sm font-medium">Invites</h1>
      <p className="mt-1 text-xs text-muted-foreground">Single-use SMTP links. People cannot join without one.</p>
      {session?.user.role === "admin" ? (
        <InviteForm />
      ) : (
        <p className="mt-6 text-sm text-muted-foreground">Only an admin can send invites.</p>
      )}
    </section>
  );
}
