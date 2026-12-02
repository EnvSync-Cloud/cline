/** Public URL of Cline's own MCP server (`services/mcp`). */
import { getEnv } from "@cline/config";

/**
 * Streamable HTTP endpoint at `/mcp`.
 *
 * Local `pnpm dev` serves the Next.js app on APP_ORIGIN (typically :3000) and the
 * MCP process on MCP_PORT (default 3001). Docker Compose + Nginx proxies `/mcp`
 * on the same origin as the app, so production and compose URLs stay on APP_ORIGIN.
 */
export function resolveMcpServerUrl(): string {
  const env = getEnv();
  const origin = env.APP_ORIGIN.replace(/\/$/, "");
  try {
    const url = new URL(origin);
    if (url.port === "3000") url.port = String(env.MCP_PORT);
    return `${url.origin}/mcp`;
  } catch {
    return `http://localhost:${env.MCP_PORT}/mcp`;
  }
}
