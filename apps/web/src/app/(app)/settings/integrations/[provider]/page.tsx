import { IntegrationProviderPanel } from "@/components/settings/integration-provider-panel";
import { SettingsShell } from "@/components/settings/settings-kit";
import { getProviderConnection, getProviderStatus, parseIntegrationProvider } from "@cline/db";
import { discordProjectHooks, getProvider, parseTriggerRules, webhookUrl } from "@cline/integrations";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function IntegrationProviderPage({ params }: { params: Promise<{ provider: string }> }) {
  const { provider: slug } = await params;
  const definition = getProvider(slug) ?? getProvider(slug.replace(/-/g, "_"));
  if (!definition) notFound();
  if (definition.dedicatedPage) redirect(definition.dedicatedPage);
  const id = parseIntegrationProvider(definition.id);
  const status = id ? await getProviderStatus(id) : null;
  const connection = id ? await getProviderConnection(id) : null;
  const triggerRules = definition.slug === "triggerdev" ? parseTriggerRules(connection?.meta ?? {}) : [];
  const discordHooks = definition.slug === "discord" ? await discordProjectHooks() : [];
  return (
    <SettingsShell title={definition.label} description={definition.description} back={{ label: "Integrations", href: "/settings/integrations" }}>
      <IntegrationProviderPanel
        slug={definition.slug}
        label={definition.label}
        description={definition.description}
        docsUrl={definition.docsUrl}
        fields={definition.fields}
        capabilities={definition.capabilities}
        webhook={
          definition.webhook
            ? {
                header: definition.webhook.header,
                signature: definition.webhook.signature,
                events: definition.webhook.events,
                instructions: definition.webhook.instructions,
                url: webhookUrl(definition.slug),
                userProvidedSecret: Boolean(definition.webhook.userProvidedSecret),
              }
            : null
        }
        initial={{
          connected: Boolean(status?.connected),
          status: status?.status ?? "disconnected",
          externalLogin: status?.externalLogin ?? null,
          masked: status?.masked ?? {},
          lastTestMessage: status?.lastTestMessage ?? null,
          lastTestOk: status?.lastTestOk ?? null,
        }}
        extraSection={definition.slug === "triggerdev" ? "trigger-rules" : definition.slug === "discord" ? "discord" : null}
        triggerRules={triggerRules}
        discordHooks={discordHooks}
      />
    </SettingsShell>
  );
}
