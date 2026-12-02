import { listIntegrations, listProjectWebhooks } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

const CARDS = [
  ["github", "GitHub", "/settings/integrations/github"],
  ["discord", "Discord", "/settings/projects/updates"],
  ["slack", "Slack", "/settings/account/notifications"],
  ["google_calendar", "Google Calendar", "/settings/account/connections"],
] as const;

export default async function IntegrationsPage() {
  const [integrations, hooks] = await Promise.all([listIntegrations(), listProjectWebhooks()]);
  const byProvider = new Map(integrations.map((item) => [item.provider, item]));
  return (
    <section className="px-8 py-8">
      <h1 className="text-lg font-medium">Integrations</h1>
      <p className="mt-2 max-w-xl text-sm text-muted-foreground">Workspace connections. Tokens stay encrypted and are not shown here.</p>
      <ul className="mt-6 grid max-w-3xl gap-3 sm:grid-cols-2">
        {CARDS.map(([provider, label, href]) => {
          const row = byProvider.get(provider);
          const discordReady = provider === "discord" && hooks.some((hook) => hook.enabled && hook.hasUrl);
          const connected = provider === "discord" ? discordReady : row?.status === "connected" && row.hasAccess;
          return (
            <li key={provider} className="rounded-md border border-border px-3 py-3">
              <p className="text-sm font-medium">{label}</p>
              <p className="text-xs text-muted-foreground">{connected ? "Connected" : "Not connected"}</p>
              <Link href={href} className="mt-2 inline-flex text-xs underline">
                Open
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
