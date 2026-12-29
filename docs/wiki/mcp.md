# MCP

## Purpose

`services/mcp` is a separate Node process. Local clients use STDIO. HTTP listens on `MCP_PORT` (3001). nginx exposes it at `/mcp`. Tool names are the public API. File names are internal.

## Owns

- `services/mcp/src/index.ts` — process entry and `register*` calls
- `services/mcp/src/scopes.ts` — read, write, admin, connector, and media checks
- `services/mcp/src/doc-tools.ts` — `registerDocTools`
- `services/mcp/src/issue-tools.ts` — `registerIssueTools` (activity, comments, relations, labels, estimates, templates, time)
- `services/mcp/src/planning-tools.ts` — `registerPlanningTools` (projects, initiatives, views, workflows, releases, cycles, deploys, roadmap)
- `services/mcp/src/inbox-sync-tools.ts` — `registerInboxSyncTools`
- `services/mcp/src/integration-tools.ts` — `registerIntegrationTools`
- `services/mcp/src/preferences-tools.ts` — `registerPreferenceTools`
- `services/mcp/src/security-tools.ts` — `registerSecurityTools`
- `services/mcp/src/agent-platform-tools.ts` — `registerAgentPlatformTools` (delegation, OAuth apps, agent webhook queue)
- `services/mcp/src/usage-export-tools.ts` — `registerUsageExportTools`
- `services/mcp/src/analytics-tools.ts` — `registerAnalyticsTools` (PostHog status and HogQL)
- `services/mcp/src/observability-tools.ts` — `registerObservabilityTools`
- `services/mcp/src/agent-tools.ts` — `registerAgentTools`
- `services/mcp/src/knowledge-tools.ts` — `registerKnowledgeTools`

## Contracts

- Auth accepts `MCP_API_KEY`, a personal API key, or an OAuth access token.
- OAuth access tokens used as MCP bearers last 30 days by default (`OAUTH_ACCESS_TTL_SECONDS`). Refresh tokens last 90 days (`OAUTH_REFRESH_TTL_SECONDS`). `client_credentials` tokens last 30 days (`OAUTH_M2M_TTL_SECONDS`). See `docs/wiki/auth.md`.
- `services/mcp/src/scopes.ts` treats `run_hogql_query` and `agent_chat_context` as read tools. `ADMIN_TOOLS` is checked before the name heuristic, so a `list_` tool in that set stays admin.
- A new tool is invisible until `register*` is called from `services/mcp/src/index.ts` and the scope check allows it.
- `GET /health` on the MCP port is the liveness check.

## Change recipes

Add a tool:

1. Add it in the module whose registrar matches the area, or add `services/mcp/src/<area>-tools.ts` with a `register*` function.
2. Call that registrar from `services/mcp/src/index.ts`.
3. If the name does not follow the read/write prefix heuristic, add it to `READ_TOOLS` or `ADMIN_TOOLS` in `services/mcp/src/scopes.ts`.
4. Implement the body by calling `@cline/db` or `@cline/integrations`. Rebuild those packages first when their types changed.

## Verify

`pnpm test:unit` includes `services/mcp/src/**/*.test.ts`.

`pnpm dev:mcp`, then `curl -fsS http://127.0.0.1:3001/health`.

## Do not

- Rename a published tool (`list_issues`, `delegate_issue`, and the rest) because a file moved.
- Register a tool that writes and leave it out of the scope check.
- Fold the MCP process into the Next.js server.
