import { analyticsStatus, HogQLError, recordAudit, runHogQLQuery } from "@cline/integrations";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { requireUser } from "./actor.js";

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return { isError: true as const, content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }] };
}

export function registerAnalyticsTools(server: McpServer) {
  server.tool("get_analytics_status", "PostHog connection status for this workspace. No secrets.", {}, async () => {
    try {
      requireUser();
      return jsonText(analyticsStatus());
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "run_hogql_query",
    "Run one read-only HogQL query against the connected PostHog project.",
    { query: z.string().trim().min(1).max(20_000), limit: z.number().int().min(1).max(1000).optional() },
    async ({ query, limit }) => {
      try {
        const actor = requireUser();
        const result = await runHogQLQuery(query, limit);
        await recordAudit({
          actorId: actor.id,
          action: "analytics.hogql_query",
          entityType: "analytics",
          entityId: actor.id,
          metadata: { via: "mcp", configured: result.configured, query: query.slice(0, 500) },
        });
        return jsonText(result);
      } catch (error) {
        try {
          const actor = requireUser();
          await recordAudit({
            actorId: actor.id,
            action: "analytics.hogql_query",
            entityType: "analytics",
            entityId: actor.id,
            metadata: { via: "mcp", error: error instanceof HogQLError ? error.message : "failed", query: query.slice(0, 500) },
          });
        } catch {
          /* keep the tool error */
        }
        return failure(error);
      }
    },
  );
}
