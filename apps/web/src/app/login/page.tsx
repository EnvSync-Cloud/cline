import PixelBlast from "@/components/backgrounds/pixel-blast";
import { PasskeyLogin } from "@/components/auth/passkey-login";
import { ClineMark } from "@/components/brand/cline-mark";
import { devAuthEnabled, getEnv } from "@cline/config";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  invite: "That invite link is invalid, expired, or already used.",
  denied: "Sign-in was denied. An invite for this email is required.",
  state: "Sign-in expired. Start again.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (devAuthEnabled()) redirect("/api/auth/dev");
  const { error } = await searchParams;
  const env = getEnv();
  const ready = Boolean(env.OIDC_ISSUER_URL && env.OIDC_CLIENT_ID && env.OIDC_CLIENT_SECRET);
  return (
    <div className="relative h-dvh overflow-hidden bg-background">
      <PixelBlast
        className="pointer-events-none"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        color="#8B7CFF"
        edgeFade={0.2}
        hoverEffect="none"
        enableRipples={false}
      />
      <main className="relative z-10 mx-auto flex h-full max-w-md flex-col justify-center px-6">
        <ClineMark className="mb-4 h-8 w-8" />
        <h1 className="text-lg font-medium">Sign in to Cline</h1>
        <p className="mt-2 text-sm text-muted-foreground">Access is invite-only. There is no public signup.</p>
        {error && ERRORS[error] ? <p className="mt-4 text-sm text-red-300">{ERRORS[error]}</p> : null}
        {ready ? (
          <a href="/api/auth/login" className="mt-6 inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm text-primary-foreground">
            Continue with SSO
          </a>
        ) : (
          <p className="mt-6 text-sm text-muted-foreground">Set OIDC_ISSUER_URL, OIDC_CLIENT_ID, and OIDC_CLIENT_SECRET to enable single sign-on.</p>
        )}
        <PasskeyLogin />
      </main>
    </div>
  );
}
