# Wiki log

Append a line when a page changes. Do not rewrite history.

- 2026-12-29 — documents: the doc column stays 704px; the margin lane is reserved only when a thread or draft is visible.
- 2026-12-29 — documents: sidebar sort modes and persisted rank rewrites; folder delete from the sidebar; first paint is formatted HTML. auth, mcp: OAuth access 30 days, refresh 90 days, machine tokens 30 days, overridable by env.
- 2026-12-19 — Created the wiki (invariants, web, database, realtime, search, github, releases, roadmap, documents, agent, mcp, auth). Removed the root implementation plan and the UI polish plan after moving the still-true rules here.
- 2026-12-19 — realtime: live refresh stops on pagehide.
- 2026-12-29 — search: Cmd+K ranks issues and docs with title prefix, key lookup, snippets, and team visibility in the SQL. Body ILIKE stays limited to a missing ParadeDB.
- 2026-12-29 — search: document role follows the page, including a doc whose folder differs from its parent, and is created without ParadeDB. Key prefixes stay inside the lexical limit.
