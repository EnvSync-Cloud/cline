import { McpConnectClient } from "@/components/settings/mcp-connect-client";
import { SettingsShell } from "@/components/settings/settings-kit";
import { resolveMcpServerUrl } from "@/lib/mcp-server-url";
import { listIntegrations, listProjectWebhooks } from "@cline/db";
import { CalendarDays, ChevronRight, Github, MessageCircle, Slack } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";

const CARDS: { provider: "github" | "discord" | "slack" | "google_calendar"; label: string; description: string; href: string; icon: ReactNode; tint: string }[] = [
  { provider: "github", label: "GitHub", description: "Link pull requests and commits to issues and automate workflows", href: "/settings/integrations/github", icon: <Github className="h-[18px] w-[18px]" />, tint: "#e6e6e8" },
  { provider: "discord", label: "Discord", description: "Post project status changes and updates to a Discord channel", href: "/settings/projects/updates", icon: <MessageCircle className="h-[18px] w-[18px]" />, tint: "#5865f2" },
  { provider: "slack", label: "Slack", description: "Receive notifications for issues and projects in Slack", href: "/settings/account/notifications", icon: <Slack className="h-[18px] w-[18px]" />, tint: "#e01e5a" },
  { provider: "google_calendar", label: "Google Calendar", description: "Show cycles and due dates next to your calendar events", href: "/settings/account/connections", icon: <CalendarDays className="h-[18px] w-[18px]" />, tint: "#4285f4" },
];

export default async function IntegrationsPage() {
  const [integrations, hooks] = await Promise.all([listIntegrations(), listProjectWebhooks()]);
  const byProvider = new Map(integrations.map((item) => [item.provider, item]));
  const serverUrl = resolveMcpServerUrl();
  return (
    <SettingsShell title="Integrations" description="Connect Cline to the tools your team already uses. Tokens stay encrypted and are never shown here.">
      <McpConnectClient serverUrl={serverUrl} />
      <section>
        <h2 className="mb-2 px-0.5 text-[13px] font-medium text-foreground">Workspace integrations</h2>
        <div className="overflow-hidden rounded-[8px] border border-[#24252a] bg-[#17181b]">
          {CARDS.map((card) => {
            const row = byProvider.get(card.provider);
            const connected = card.provider === "discord" ? hooks.some((hook) => hook.enabled && hook.hasUrl) : row?.status === "connected" && row.hasAccess;
            return (
              <Link key={card.provider} href={card.href} className="group flex min-h-[60px] items-center gap-3 border-t border-[#1f2127] px-4 py-3 first:border-t-0 hover:bg-white/[0.02]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[#2b2c31] bg-[#1f2024]" style={{ color: card.tint }}>
                  {card.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium text-[#e6e6e8]">{card.label}</span>
                  <span className="block truncate text-[12px] text-[#8a8b91]">{card.description}</span>
                </span>
                <span
                  className={
                    connected
                      ? "inline-flex h-[22px] items-center gap-1.5 rounded-full border border-[#4cb782]/30 bg-[#4cb782]/[0.08] px-2 text-[11px] text-[#7fd1a6]"
                      : "inline-flex h-[22px] items-center gap-1.5 rounded-full border border-[#2b2c31] px-2 text-[11px] text-[#8a8b91]"
                  }
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: connected ? "#4cb782" : "#6b6c72" }} />
                  {connected ? "Connected" : "Not connected"}
                </span>
                <ChevronRight className="h-4 w-4 text-[#6b6c72] transition-colors group-hover:text-[#e6e6e8]" />
              </Link>
            );
          })}
        </div>
        <p className="mt-3 px-0.5 text-[12px] text-[#8a8b91]">
          Admins can also{" "}
          <Link href="/settings/administration/mcp" className="text-[#a5b4fc] hover:underline">
            manage workspace MCP connectors
          </Link>
          .
        </p>
      </section>
    </SettingsShell>
  );
}
