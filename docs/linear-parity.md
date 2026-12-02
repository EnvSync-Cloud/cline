# Linear parity

Marks compare this workspace with the Linear product areas called out in `PLAN.md`. ✅ shipped, 🟡 partial, ❌ not in this product or explicitly deferred.

| Area | Mark | Notes |
| --- | --- | --- |
| Issues | ✅ | Workflow states, priority, estimates, labels, parents, relations, comments, activity, time tracking, templates. |
| My issues | ✅ | `/my-issues`. |
| Projects | ✅ | Projects, statuses, milestones, updates, templates, multi-team links. |
| Initiatives | ✅ | Initiative pages and project links. |
| Views | ✅ | Saved views, filters, team view routes. |
| Teams | ✅ | Shortcodes, hierarchy, members, per-team settings. |
| Cycles | ✅ | Team cycles, rollover job, `/cycles`. |
| Sprints | ❌ | Removed in favor of Cycles (sole timebox). Jira sprints import as cycles by name. |
| Documents | ✅ | Pages, BlockSuite, Yjs sync, templates. |
| Inbox | ✅ | Notifications and inbox filters. |
| Pulse | 🟡 | Feed exists at `/pulse`. Not a full Linear Pulse analytics suite. |
| Reviews | 🟡 | Reviews route exists and ties to GitHub links. Not a full review product. |
| Automations | 🟡 | `/automations` is live. The document scope tab links there. Not a 1:1 Linear automation builder. |
| Agents | ✅ | Delegation, agent comments, OAuth agent apps. |
| Search | ✅ | Workspace search. |
| Roadmap | 🟡 | Public roadmap feature flag and settings page. |
| Releases | 🟡 | Release records and pages. No environment release tree (Item 63). |
| GitHub | ✅ | App connection, PR/branch links, repo sync cron. |
| API | 🟡 | REST `/api/v1`, OAuth apps, personal keys. No GraphQL API. |
| MCP | ✅ | STDIO and HTTP MCP, including Phase 8 usage, export, and import tools. |
| Import / export | 🟡 | Full JSON export. Jira and Linear import parse uploaded JSON/CSV only. No live Jira REST or Linear GraphQL calls. |
| Usage | ✅ | Daily series, per-user breakdown, limits, storage snapshot cron, logged-time rollups. |
| Auth | ✅ | OIDC, invites, passkeys, dev login. Single organization, no tenant id. |
| Analytics | ❌ | PostHog, OpenTelemetry query, and the release tree are deferred (Item 63). |
| Customer asks | ❌ | No Linear Asks / customer request intake. |

Settings routes that now have real pages are no longer Phase 8 stubs. Unknown settings routes still use the generic empty state.
