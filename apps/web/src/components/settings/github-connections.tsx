"use client";

import { cn, toast } from "@cline/ui";
import { ExternalLink, Github } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { SettingsRow, SettingsSection, settingsButtonClass, settingsDangerButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";

type AppSummary = {
  appId: number;
  slug: string;
  name: string;
  clientId: string;
  htmlUrl: string;
  ownerLogin: string | null;
  installationId: number | null;
  installedAt: string | null;
  status: "pending_install" | "connected" | "disconnected";
  registeredAt: string;
  installUrl: string;
  manageUrl: string | null;
  hasWebhookSecret: boolean;
};

type Status = {
  isAdmin: boolean;
  app: AppSummary | null;
  appWebhookUrl: string | null;
  member: { linked: boolean; githubLogin: string | null; name: string | null; avatarUrl: string | null; email: string | null; scopes: string[]; linkedAt: string | null; via: "oauth" | "manual" | null };
  oauth: { configured: boolean; callbackUrl: string };
};

const RESULT_MESSAGES: Record<string, [string, string?]> = {
  app_connected: ["GitHub App connected"],
  app_state_invalid: ["GitHub App", "The registration link expired or was opened in another session. Try again."],
  app_missing_code: ["GitHub App", "GitHub did not return a registration code."],
  app_conversion_failed: ["GitHub App", "Could not finish the registration with GitHub. Codes expire after one hour."],
  app_install_admin_required: ["GitHub App", "Only an admin can finish the installation."],
  app_install_missing: ["GitHub App", "GitHub did not send an installation id."],
  app_install_failed: ["GitHub App", "Could not verify the installation with GitHub."],
  oauth_linked: ["GitHub account linked"],
  oauth_state_invalid: ["GitHub", "The link request expired. Try again."],
  oauth_denied: ["GitHub", "Authorization was cancelled."],
  oauth_missing_code: ["GitHub", "GitHub did not return an authorization code."],
  oauth_failed: ["GitHub", "Could not link your GitHub account."],
};

function StatusBadge({ status }: { status: "none" | AppSummary["status"] }) {
  const map = {
    none: ["Not registered", "bg-[#26272c] text-[#9b9ca3]"],
    pending_install: ["Registered — awaiting install", "bg-amber-500/10 text-amber-300"],
    connected: ["Connected", "bg-emerald-500/10 text-emerald-300"],
    disconnected: ["Disconnected", "bg-[#26272c] text-[#9b9ca3]"],
  } as const;
  const [label, tone] = map[status];
  return <span className={cn("inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-[12px] font-medium", tone)}>{label}</span>;
}

function Mono({ children }: { children: React.ReactNode }) {
  return <span className="font-mono text-[12px] text-[#c8c9ce]">{children}</span>;
}

export function GithubConnections() {
  const [status, setStatus] = useState<Status | null>(null);
  const [org, setOrg] = useState("");
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/integrations/github/status", { cache: "no-store" });
    if (response.ok) setStatus((await response.json()) as Status);
  }, []);

  useEffect(() => {
    void load();
    const params = new URLSearchParams(window.location.search);
    const result = params.get("github");
    if (result && RESULT_MESSAGES[result]) {
      const [title, body] = RESULT_MESSAGES[result];
      toast(title, body);
      params.delete("github");
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    }
  }, [load]);

  async function remove(path: string, ok: string) {
    setPending(true);
    try {
      const response = await fetch(path, { method: "DELETE" });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error ?? "Request failed");
      toast(ok);
      await load();
    } catch (error) {
      toast("GitHub", error instanceof Error ? error.message : "Request failed");
    } finally {
      setPending(false);
    }
  }

  if (!status) return <div className="h-[180px] animate-pulse rounded-[8px] border border-[#24252a] bg-[#17181b]" />;
  const app = status.app;
  const registerHref = `/api/integrations/github/manifest/start${org.trim() ? `?org=${encodeURIComponent(org.trim())}` : ""}`;

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection title="Organization GitHub App" description="Register a private GitHub App for this workspace with the GitHub App Manifest flow, then install it on your organization or repositories.">
        <SettingsRow label="Status" description={app ? `${app.name} · registered ${new Date(app.registeredAt).toLocaleDateString()}` : "No GitHub App is registered yet."}>
          <StatusBadge status={app ? app.status : "none"} />
        </SettingsRow>
        {app ? (
          <>
            <SettingsRow label="App" description={app.ownerLogin ? `Owned by ${app.ownerLogin}` : "Owned by a personal account"}>
              <a className="inline-flex items-center gap-1 text-[13px] text-[#c8c9ce] hover:text-foreground" href={app.htmlUrl} target="_blank" rel="noreferrer">
                <Mono>{app.slug}</Mono>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </SettingsRow>
            <SettingsRow label="App ID">
              <Mono>{app.appId}</Mono>
            </SettingsRow>
            <SettingsRow label="Installation" description={app.installedAt ? `Installed ${new Date(app.installedAt).toLocaleString()}` : "Install the app to grant repository access."}>
              {app.installationId ? <Mono>{app.installationId}</Mono> : null}
              {status.isAdmin ? (
                <a className={app.installationId ? settingsButtonClass : settingsPrimaryButtonClass} href={app.manageUrl ?? app.installUrl} target={app.manageUrl ? "_blank" : undefined} rel="noreferrer">
                  {app.installationId ? "Manage installation" : "Install on GitHub"}
                </a>
              ) : null}
            </SettingsRow>
            <SettingsRow label="Webhooks" description={status.appWebhookUrl ? status.appWebhookUrl : "Disabled. GitHub can't reach localhost — set GITHUB_APP_PUBLIC_URL to a public tunnel before registering."}>
              <span className="text-[12px] text-muted-foreground">{app.hasWebhookSecret ? "Secret stored" : "No secret"}</span>
            </SettingsRow>
            {status.isAdmin ? (
              <SettingsRow label="Disconnect" description="Removes the stored app credentials from Cline. Delete the app on GitHub to revoke it there.">
                <button type="button" className={settingsDangerButtonClass} disabled={pending} onClick={() => void remove("/api/integrations/github/manifest", "GitHub App disconnected")}>
                  Disconnect
                </button>
              </SettingsRow>
            ) : null}
          </>
        ) : status.isAdmin ? (
          <SettingsRow label="GitHub organization" description="Optional. Leave empty to register the app on your personal account.">
            <input className={cn(settingsInputClass, "w-[180px]")} placeholder="acme-inc" value={org} onChange={(event) => setOrg(event.target.value)} aria-label="GitHub organization" />
            <a className={settingsPrimaryButtonClass} href={registerHref}>
              <Github />
              Register GitHub App
            </a>
          </SettingsRow>
        ) : (
          <SettingsRow label="Admin required" description="Ask a workspace admin to register the GitHub App." />
        )}
        {!app && status.isAdmin && !status.appWebhookUrl ? (
          <SettingsRow label="Local development" description="GitHub rejects localhost webhook URLs, so the app is registered with webhooks off. Set GITHUB_APP_PUBLIC_URL to an ngrok or cloudflared URL first to receive events." />
        ) : null}
      </SettingsSection>

      <SettingsSection title="Personal GitHub account" description="Link your own GitHub account so pull requests, reviews and mentions map to you.">
        {status.member.linked ? (
          <SettingsRow label={status.member.name ?? `@${status.member.githubLogin}`} description={`@${status.member.githubLogin}${status.member.email ? ` · ${status.member.email}` : ""}${status.member.linkedAt ? ` · linked ${new Date(status.member.linkedAt).toLocaleDateString()}` : ""}${status.member.via === "manual" ? " · set manually" : ""}`}>
            {status.member.avatarUrl ? <img src={status.member.avatarUrl} alt="" className="h-6 w-6 rounded-full" /> : null}
            {status.oauth.configured && status.member.via === "manual" ? (
              <a className={settingsButtonClass} href="/api/integrations/github/oauth/start">
                Verify with GitHub
              </a>
            ) : null}
            <button type="button" className={settingsDangerButtonClass} disabled={pending} onClick={() => void remove("/api/integrations/github/oauth", "GitHub account unlinked")}>
              Disconnect
            </button>
          </SettingsRow>
        ) : (
          <SettingsRow label="GitHub account" description={status.oauth.configured ? "Not linked." : "GitHub OAuth isn't configured. Set GITHUB_OAUTH_CLIENT_ID and GITHUB_OAUTH_CLIENT_SECRET in .env."}>
            {status.oauth.configured ? (
              <a className={settingsPrimaryButtonClass} href="/api/integrations/github/oauth/start">
                <Github />
                Link GitHub account
              </a>
            ) : (
              <button type="button" className={settingsButtonClass} disabled>
                Link GitHub account
              </button>
            )}
          </SettingsRow>
        )}
        {!status.oauth.configured && status.isAdmin ? (
          <SettingsRow label="OAuth callback URL" description="Use this as the Authorization callback URL when you create the GitHub OAuth App.">
            <Mono>{status.oauth.callbackUrl}</Mono>
          </SettingsRow>
        ) : null}
      </SettingsSection>
    </div>
  );
}
