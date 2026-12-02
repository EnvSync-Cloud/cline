import { IntegrationsDirectory, type CatalogCard } from "@/components/settings/integrations-directory";
import { SettingsShell } from "@/components/settings/settings-kit";
import { listIntegrations, listProjectWebhooks } from "@cline/db";
import { analyticsStatus, otelStatus, providerCatalog } from "@cline/integrations";

export const dynamic = "force-dynamic";

export default async function IntegrationsPage() {
  const [catalog, integrations, hooks, otel] = await Promise.all([
    providerCatalog().catch(() => []),
    listIntegrations().catch(() => []),
    listProjectWebhooks().catch(() => []),
    otelStatus().catch(() => ({ configured: false, baseUrl: "", hasAuth: false })),
  ]);
  const posthog = analyticsStatus();
  const byProvider = new Map(integrations.map((item) => [item.provider, item]));
  const seen = new Set(catalog.map((item) => item.slug));

  const cards: CatalogCard[] = catalog.map((item) => {
    const row = byProvider.get(item.id);
    const connected = Boolean(item.status?.connected) || (row?.status === "connected" && Boolean(row.hasAccess));
    return {
      id: item.id,
      slug: item.slug,
      label: item.label,
      category: item.category,
      description: item.description,
      capabilities: item.capabilities,
      href: item.dedicatedPage ?? `/settings/integrations/${item.slug}`,
      connected,
      statusLabel: connected ? "Connected" : "Not connected",
    };
  });

  const extras: CatalogCard[] = [
    !seen.has("mcp")
      ? {
          id: "mcp",
          slug: "mcp",
          label: "MCP",
          category: "AI & Agents",
          description: "Connect Cursor or Claude Desktop to this workspace",
          capabilities: ["read", "write"],
          href: "/settings/integrations/mcp",
          connected: true,
          statusLabel: "Available",
        }
      : null,
    !seen.has("posthog")
      ? {
          id: "posthog",
          slug: "posthog",
          label: "PostHog",
          category: "Analytics",
          description: "Product analytics, funnels, and HogQL inside the workspace",
          capabilities: ["read"],
          href: "/settings/integrations/posthog",
          connected: posthog.queryConfigured,
          statusLabel: posthog.queryConfigured ? "Connected" : "Not connected",
        }
      : null,
    !seen.has("opentelemetry")
      ? {
          id: "opentelemetry",
          slug: "opentelemetry",
          label: "OpenTelemetry",
          category: "Observability",
          description: "Query Jaeger, Tempo, or SigNoz traces from inside Cline",
          capabilities: ["read"],
          href: "/settings/integrations/opentelemetry",
          connected: otel.configured,
          statusLabel: otel.configured ? "Connected" : "Not configured",
        }
      : null,
    !seen.has("slack")
      ? {
          id: "slack",
          slug: "slack",
          label: "Slack",
          category: "Collaboration",
          description: "Receive notifications for issues and projects in Slack",
          capabilities: ["webhook"],
          href: "/settings/account/notifications",
          connected: byProvider.get("slack")?.status === "connected",
          statusLabel: byProvider.get("slack")?.status === "connected" ? "Connected" : "Not connected",
        }
      : null,
    !seen.has("google-calendar") && !seen.has("google_calendar")
      ? {
          id: "google_calendar",
          slug: "google_calendar",
          label: "Google Calendar",
          category: "Collaboration",
          description: "Show cycles and due dates next to your calendar events",
          capabilities: ["oauth", "sync"],
          href: "/settings/account/connections",
          connected: byProvider.get("google_calendar")?.status === "connected",
          statusLabel: byProvider.get("google_calendar")?.status === "connected" ? "Connected" : "Not connected",
        }
      : null,
    !seen.has("discord")
      ? {
          id: "discord",
          slug: "discord",
          label: "Discord",
          category: "Collaboration",
          description: "Post project status changes and updates to a Discord channel",
          capabilities: ["webhook"],
          href: "/settings/projects/updates",
          connected: hooks.some((hook) => hook.enabled && hook.hasUrl),
          statusLabel: hooks.some((hook) => hook.enabled && hook.hasUrl) ? "Connected" : "Not connected",
        }
      : null,
  ].filter((card): card is CatalogCard => card !== null);

  return (
    <SettingsShell title="Integrations" description="Connect Cline to the tools your team already uses. Tokens stay encrypted and are never shown here." wide>
      <IntegrationsDirectory cards={[...cards, ...extras]} />
    </SettingsShell>
  );
}
