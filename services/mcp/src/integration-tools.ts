import { INTEGRATION_PROVIDERS } from "@cline/config";
import { listProviderStatuses } from "@cline/db";
import { connectProvider, providerCatalog, recordAudit, rotateProviderWebhookSecret, syncDrataFindings, syncIssuesToAirtable, syncVantaFindings, testProvider } from "@cline/integrations";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { requireAdmin } from "./actor.js";

const providerEnum = z.enum(INTEGRATION_PROVIDERS);

function text(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

export function registerIntegrationTools(server: McpServer): void {
  server.tool("list_integration_providers", "List integration providers and connection status. No secrets.", {}, async () => {
    const catalog = await providerCatalog();
    const statuses = await listProviderStatuses();
    const present = new Set(catalog.map((provider) => provider.id));
    const extras = (["slack", "google_calendar"] as const).filter((id) => !present.has(id)).map((id) => ({ id, slug: id, label: id, status: statuses.find((row) => row.provider === id) ?? null }));
    return text({ providers: [...catalog, ...extras], statuses });
  });
  server.tool(
    "connect_integration",
    "Store encrypted credentials for a workspace integration. Admin only.",
    { provider: providerEnum, fields: z.record(z.string()).default({}), externalLogin: z.string().optional() },
    async ({ provider, fields, externalLogin }) => {
      const admin = requireAdmin();
      const result = await connectProvider(provider, fields, externalLogin);
      await recordAudit({ actorId: admin.id, action: "integration.connected", entityType: "integration", entityId: provider });
      return text(result);
    },
  );
  server.tool("test_integration", "Run a provider connection test and store the result. Admin only.", { provider: providerEnum }, async ({ provider }) => {
    const admin = requireAdmin();
    const result = await testProvider(provider);
    await recordAudit({ actorId: admin.id, action: "integration.tested", entityType: "integration", entityId: provider, metadata: { ok: result.ok } });
    return text(result);
  });
  server.tool("sync_airtable", "Upsert Cline issues into the connected Airtable base. Admin only.", {}, async () => {
    requireAdmin();
    return text(await syncIssuesToAirtable());
  });
  server.tool("sync_vanta", "Pull failing Vanta tests into Cline issues. Admin only.", {}, async () => {
    requireAdmin();
    return text(await syncVantaFindings());
  });
  server.tool("sync_drata", "Pull failing Drata monitors into Cline issues. Admin only.", {}, async () => {
    requireAdmin();
    return text(await syncDrataFindings());
  });
  server.tool("rotate_integration_webhook_secret", "Rotate a provider webhook signing secret. Shown once. Admin only.", { provider: providerEnum }, async ({ provider }) => {
    const admin = requireAdmin();
    const result = await rotateProviderWebhookSecret(provider);
    await recordAudit({ actorId: admin.id, action: "integration.webhook_rotated", entityType: "integration", entityId: provider });
    return text(result);
  });
}
