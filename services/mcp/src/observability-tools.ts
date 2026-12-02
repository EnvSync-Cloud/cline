import { getReleaseTree } from "@cline/db";
import { queryOtel, recordAudit, saveOtelQueryConfig, otelStatus } from "@cline/integrations";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { requireAdmin, requireUser } from "./actor.js";

const uuid = z.string().uuid();

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return { isError: true as const, content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }] };
}

function publicOverview(overview: { configured: boolean; flavor: string | null; services: string[]; spans: unknown[]; error: string | null }) {
  return { configured: overview.configured, flavor: overview.flavor, services: overview.services, spans: overview.spans, error: overview.error };
}

export function registerObservabilityTools(server: McpServer) {
  server.tool("get_otel_config", "OpenTelemetry query backend status. Does not return the auth header. Admin only.", {}, async () => {
    try {
      requireAdmin();
      const status = await otelStatus();
      return jsonText({ configured: status.configured, baseUrl: status.baseUrl, hasAuth: status.hasAuth });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "set_otel_config",
    "Set or clear the OpenTelemetry query base URL and optional auth header. The header is stored encrypted and is not returned. Admin only.",
    {
      baseUrl: z.string().max(500),
      authHeader: z.string().max(500).optional(),
      clearAuth: z.boolean().optional(),
    },
    async ({ baseUrl, authHeader, clearAuth }) => {
      try {
        const actor = requireAdmin();
        const status = await saveOtelQueryConfig({ baseUrl, authHeader, clearAuth });
        await recordAudit({
          actorId: actor.id,
          action: status.configured ? "otel.configured" : "otel.cleared",
          entityType: "integration",
          entityId: "opentelemetry",
          metadata: { configured: status.configured, hasAuth: status.hasAuth },
        });
        return jsonText({ configured: status.configured, baseUrl: status.baseUrl, hasAuth: status.hasAuth });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "list_otel_services",
    "Services reported by the configured trace backend. Admin only.",
    {},
    async () => {
      try {
        requireAdmin();
        const overview = await queryOtel({ limit: 1 });
        return jsonText({ configured: overview.configured, flavor: overview.flavor, services: overview.services, error: overview.error });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "list_otel_traces",
    "Recent traces from the configured trace backend. Read-only. Admin only.",
    { service: z.string().max(200).optional(), limit: z.number().int().min(1).max(50).optional() },
    async ({ service, limit }) => {
      try {
        requireAdmin();
        if (service && !/^[\w .:@/-]{1,200}$/.test(service)) return failure(new Error("Invalid service name"));
        return jsonText(publicOverview(await queryOtel({ service, limit })));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "get_release_tree",
    "Release map across dev, staging, and prod, derived from deploy runs and linked issues.",
    { releaseId: uuid },
    async ({ releaseId }) => {
      try {
        requireUser();
        const tree = await getReleaseTree(releaseId);
        if (!tree) return failure(new Error("Release not found"));
        return jsonText(tree);
      } catch (error) {
        return failure(error);
      }
    },
  );
}
