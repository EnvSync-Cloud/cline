import { buildAgentWorkspaceSnapshot } from "@cline/db";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { requireUser } from "./actor.js";

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return { isError: true as const, content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }] };
}

export function registerAgentTools(server: McpServer) {
  server.tool(
    "agent_chat_context",
    "Return the signed-in user's workspace snapshot: open issues, overdue issues, active cycles, recent project updates, and recent document titles.",
    {},
    async () => {
      try {
        const actor = requireUser();
        const snapshot = await buildAgentWorkspaceSnapshot({ id: actor.id, role: actor.role, name: null, email: actor.email });
        return jsonText(snapshot);
      } catch (error) {
        return failure(error);
      }
    },
  );
}
