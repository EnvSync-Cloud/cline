import { devAuthEnabled } from "@cline/config";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  if (devAuthEnabled()) redirect("/api/auth/dev");
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <h1 className="text-lg font-medium">Sign in to Cline</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Access is invite-only. Set OIDC_ISSUER_URL, OIDC_CLIENT_ID, and OIDC_CLIENT_SECRET to enable single sign-on. There is no public signup.
      </p>
    </main>
  );
}
