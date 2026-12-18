import { runConfiguredKnowledgeIndex, searchKnowledge } from "@cline/integrations";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { requireAdmin, requireUser } from "./actor.js";

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return { isError: true as const, content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }] };
}

export function registerKnowledgeTools(server: McpServer) {
  server.tool(
    "reindex_knowledge",
    "Rebuild the Pinecone knowledge index from saved settings. Admin only. Uses that admin's agent provider for embeddings.",
    {},
    async () => {
      try {
        const actor = requireAdmin();
        return jsonText(await runConfiguredKnowledgeIndex({ mode: "full", actorUserId: actor.id }));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "search_knowledge",
    "Semantic search over workspace knowledge. Drops documents and issues the caller cannot open.",
    { query: z.string().trim().min(1).max(2_000) },
    async ({ query }) => {
      try {
        const actor = requireUser();
        return jsonText(await searchKnowledge(query, actor.id));
      } catch (error) {
        return failure(error);
      }
    },
  );
}
