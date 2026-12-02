# Cline — Consolidated End-to-End Implementation Plan (v2)

**Last updated:** 2 Dec 2026 · **Owner:** Jyotirmoy Bandyopadhayaya · **Status:** Part A (Foundation) is built; Part B (Phases 1–8) is the active roadmap; Phase 9 (recurring/scheduled initiatives) is specified backlog and must not start until Phase 8 verification passes.

This file is the **binding specification** for Cline. It has two parts:

- **Part A — Foundation Contract** (§1–§4): the original architecture, end goals and non-goals. All core invariants stay binding. Three items are explicitly amended by §B.0 (owner-approved).
- **Part B — Phased Roadmap** (§B.0–§B.12A): eight sequential delivery phases plus a post-Phase-8 backlog phase (Phase 9) that deliver every requirement captured in the Linear-inspired planning session (workspace/org settings, preferences, full-page issues, projects/views/workflows, inbox & repo sync, security, public API/OAuth/MCP/agents, usage metrics, import/export, recurring/scheduled initiatives).

A coding agent MUST read this whole file, `POLISH_PLAN.md` (UI polish contract, still in force) and `README.md` before editing. **Implement one phase at a time, in order**, commit per phase on `main`, and never start phase N+1 until phase N's verification checklist passes.

Companion docs: `POLISH_PLAN.md` (P0–P2 UI/docs polish — keep intact).

> **Sprints removed (3 Dec 2026, owner-approved):** Sprints were removed from the product in favor of **Cycles as the sole timebox primitive**. Migration `0018_remove_sprints` drops the `sprints` table, `issues.sprint_id`, `deploy_runs.sprint_id`, `sprint` activity rows and the `sprint_complete` deploy trigger. The `/sprints` and `/teams/[key]/sprints` pages, sprint planner, Sprint issue property, sprint view filter, sprint server actions and the `*_sprint*` MCP tools are gone. The Jira importer maps Jira sprints onto existing Cline cycles by name. Any Sprint references left below are historical and superseded by this note.

---

# PART A — FOUNDATION CONTRACT (retained)

## 1. End Goals

Cline is a **single-org internal tool**. There is one tenant and multiple users. There are no `tenant_id` columns, no tenant isolation layers, and no multi-tenant product surface.

The finished product MUST deliver all of the following:

- **Linear-style Kanban and issue tracking**, with fixed workflow states, cycles, and labels; keyboard-first interaction; optimistic updates; and an issue detail view (the slide-over drawer is superseded by the full-page issue view — see §B.0 A3).
- **BlockSuite collaborative docs**, used as the single rich-text surface for both issue descriptions and standalone documents, with Yjs CRDT sync through a Hocuspocus WebSocket server that authenticates and authorizes every connection and persists documents to Postgres.
- **OIDC authentication + SMTP invites**. Access is gated by an invite table. Invites are single-use SMTP links. There is no self-serve signup.
- **Signed inbound webhooks** for GitHub (PR and branch events that can drive issue state transitions) and Better Stack (auto-create incident issues).
- **Append-only audit log fan-out** to Discord and email. The `audit_logs` table is append-only and is the source of outbound audit/notification events.
- **Cloudflare R2 media storage**. R2 is the S3-compatible object store for images and file attachments. Next.js API routes mint presigned upload URLs so the browser uploads directly to R2. Object keys are stored in Postgres, keyed to the owning doc or issue. BlockSuite image and attachment blocks use a custom upload handler that requests those URLs and persists the keys.
- **Upstash Redis cache + pub-sub, with graceful fallback**. Redis is used only for caching (extracted doc text, search results) and Pub/Sub (Hocuspocus presence and lightweight event fan-out / cache invalidation). Redis Streams are not used. If Redis is unavailable, cache misses fall back to Postgres; core reads, writes, and editing MUST NOT hard-fail.
- **MCP server** as a separate Node process supporting STDIO locally and HTTP at `/mcp` behind Nginx, authenticated with an API key and/or IP allowlist, exposing issue and doc tools.
- **Public read-only board/doc publishing**. Visibility is `internal` by default and `public` opt-in. Public views are isolated, unauthenticated, read-only routes that serve a **published snapshot** (static HTML/MDX export), never a live Yjs document, and MUST strip internal metadata (assignees, cycle points, internal labels). The public view MUST NOT share the React tree with the authenticated app.

Supporting platform constraints that are part of the end state:

- **Monorepo** housing `apps/web`, `services/sync`, and `services/mcp` (note: sync and MCP live under `services/`, **not** `apps/`).
- **Frontend**: Next.js + React + TypeScript + Tailwind CSS + shadcn/ui. Visual base is Circle (`ln-dev7/circle`). Board columns use Dice UI Kanban (`@diceui/kanban`). Command palette and issue drawer use shadcn `Command` and `Sheet`.
- **Database**: a single Postgres instance (Neon in production; Compose Postgres locally). Search is ParadeDB (`pg_search`) BM25 inside Postgres.
- **Deployment**: Docker Compose with an Nginx reverse proxy (`/mcp` → MCP, `/ws` → sync, `/` → Next.js). Not Cloudflare Workers.

---

## 2. Acceptance Criteria — Foundation Phases A–C (complete; retained as regression contract)

Work proceeds in the three phases below. A phase is not done until every criterion in that phase is met. Do not start a later phase's product features until the prior phase's acceptance criteria are satisfied, unless the user explicitly redirects the order.

### Foundation Phase A — Editor & Kanban Core (built; not the roadmap's Phase 1)

- Kanban board with **fixed** workflow states only: `Backlog`, `Todo`, `In Progress`, `Done`.
- Issues support **cycles** and **labels**.
- Keyboard-first UX in the spirit of Kanbi (Naresh-Khatri/kanbi): **fractional card ordering** persisted in Postgres, **global shortcuts**, and a **command palette**.
- Global shortcut hook covers at least: `c`, `j/k`, `s`, `1–4`, and `Cmd+K` (command palette).
- Optimistic updates on the board; issue detail opens in a slide-over drawer (shadcn `Sheet`) *(superseded by full-page issue view, §B.0 A3)*.
- Visual shell follows Circle's Linear-inspired layout (sidebar, dense dark-mode styling, issue list/board aesthetics). Board columns use `@diceui/kanban`.
- **BlockSuite** is the editor for both issue descriptions and standalone docs, wrapped in a thin React component and themed with shadcn CSS tokens. BlockSuite versions are pinned.
- Real-time collaboration uses **Yjs**, synced through **Hocuspocus**, with authentication checks on the sync server and persistence to Postgres (use a direct / unpooled connection for long-lived sync writes when talking to Neon).
- Postgres schema exists for users, invites, issues, states, cycles, labels, the doc tree, Yjs snapshots, media object keys, and `audit_logs`.
- The schema contains **zero** `tenant_id` columns (or equivalent tenant-isolation fields) anywhere.

### Foundation Phase B — Auth, Webhooks & Audit Log (built)

- **OIDC SSO** (Google, GitHub, or a custom IdP — wire the IdP the user names; if unspecified, ask before choosing).
- Access is **invite-gated**: a user cannot sign in unless they have a valid invite.
- Invites are **single-use SMTP links**. There is no self-serve signup path, public registration form, or open allowlist bypass.
- **Signed** inbound GitHub webhooks handle PR and branch events and can transition issue state.
- **Signed** inbound Better Stack webhooks auto-create incident issues.
- An append-only `audit_logs` table records security- and product-relevant events and **streams outbound** to Discord and email. Rows are never updated or deleted as part of normal operation.

### Foundation Phase C — Folder/Doc Hierarchy, Review, Search & Public Publish (built)

- Confluence-style **folder/space hierarchy** with nested pages and drag-and-drop ordering, modeled in Postgres (BlockSuite does not provide this tree).
- **Per-folder and per-doc RBAC overrides** (inherited folder permissions with explicit overrides). BlockSuite is not an authorization system; the app must authorize access before exposing a `Y.Doc`.
- **ParadeDB** (`pg_search`) BM25 full-text search inside Postgres, updated transactionally when extracted Yjs plain text is flushed, with folder/doc permission filters in the same SQL query. Meilisearch is an optional future upgrade only, not part of this phase's required work. Orama is rejected.
- **Block-anchored inline review comments** on BlockSuite documents.
- **Isolated public publish snapshots**: a visibility flag (`internal` default, `public` opt-in); a separate unauthenticated read-only route; published static HTML/MDX export at publish time; internal metadata stripped; no shared React tree with the authenticated app; never serve live Yjs to the public route.

---

## 3. Explicit Non-Goals

The following are out of scope. Do not implement them, "just in case," or as drive-by additions:

- **No multi-tenancy.** Zero `tenant_id` columns. Zero tenant isolation layers, org-switchers, or per-tenant routing.
- **No public self-serve signup.** Membership is invite-only.
- ~~No ClickUp-style custom views~~ — **SUPERSEDED by §B.0 A1.** Linear-style *saved views* (filter-based, not a freeform ClickUp view builder) are now in scope in Phase 4.
- **No real-time requirement beyond Yjs CRDT** and ephemeral Hocuspocus presence (Redis Pub/Sub may fan out presence and cache invalidation only). Do not introduce Redis Streams, additional CRDT stacks, or a second realtime bus "for everything."
- **Cloudflare Workers deployment is rejected.** The deployment target is Docker Compose with an Nginx reverse proxy (or a later systemd unit that preserves the same process layout). Do not migrate the app, sync server, or MCP server onto Workers, Pages Functions, or Durable Objects as the primary deploy path.

Additional rejections already decided in the architecture plan (do not reopen them in code):

- Redis is for cache + Pub/Sub only, never Streams.
- Search is ParadeDB first; do not adopt Orama / Orama Cloud.
- Do not bolt a Markdown-wiki editor onto the Kanban board. BlockSuite is the single rich-text surface for docs and issue descriptions.

---

## 4. Agent Scope & Change-Control Rule

This section is **binding**.

The coding agent MUST implement only what this specification describes, in the repository layout already scaffolded (`apps/web`, `services/sync`, `services/mcp`, Docker Compose, Nginx).

The coding agent MUST NOT add features, dependencies, product surfaces, services, or architectural changes that are outside this specification without first asking the user and receiving **explicit approval**.

That rule includes, without limitation:

- New features not listed in End Goals or the current phase's acceptance criteria.
- New runtime dependencies, cloud vendors, or data stores (for example a second database, a queue, an analytics SDK, or an alternative editor).
- Changes to the deploy topology (including Cloudflare Workers, extra Compose services not required here, or replacing Nginx).
- Introducing multi-tenancy, self-serve signup, custom views, Redis Streams, Orama, or a second rich-text editor.
- Expanding a phase's scope, skipping required acceptance criteria, or treating a Non-Goal as optional.

If a task is ambiguous, conflicts with this document, or seems to require an out-of-spec change, the agent MUST stop and ask. Silence is not approval. A prior conversation, a README comment, or an inferred "nice to have" is not approval.

TODO stubs left in this scaffold (OIDC, R2 uploads, webhooks, Redis, BlockSuite, Kanban, Hocuspocus/Yjs, MCP tools) exist so implementation can be filled in **against this specification**. Filling in a stub is in scope. Replacing the stub's intended design with a different architecture is not, unless the user explicitly approves the change.

---

# PART B — PHASED ROADMAP

## §B.0 Owner-Approved Amendments & Change-Control

On 2 Dec 2026 the owner explicitly approved the scope in Part B. This satisfies the §4 change-control rule **for the items listed in Part B only**. Everything not listed still requires approval.

| ID | Amendment | Replaces |
|----|-----------|----------|
| **A1** | Linear-style **saved views** (filter-based, per user/team/workspace) are in scope. | Non-goal "no ClickUp-style custom views" (a freeform ClickUp view *builder* remains out of scope). |
| **A2** | **Per-project custom workflows** (state pipelines + transitions) in scope. The 4 fixed states become the seeded *default workflow*. | "Fixed workflow states only". |
| **A3** | **Full-page issue view** replaces the slide-over issue drawer. | "Slide-over issue detail drawer". |
| **A4** | New runtime deps approved **only** as listed per phase (Twemoji `@twemoji/api`, `frimousse`, `@simplewebauthn/server` + `/browser`, `mermaid`, `@modelcontextprotocol/sdk` client already present, `sharp` optional for logo resize). Any other dep → ask. | "No new runtime dependencies". |

**Invariants that remain binding (do not reopen):**
1. **Single-org.** One tenant, many users. **Zero `tenant_id`** (or equivalent) columns anywhere. No workspace URL/slug, no org switcher *logic* (the sidebar top-left "org switcher" is a visual header for the single workspace: logo + name menu, no multi-workspace switching), no regions.
2. **Postgres + Drizzle** (Neon prod / Compose local). Search = ParadeDB BM25. No second database.
3. **Redis = Upstash cache + Pub/Sub only** (never Streams); every Redis call degrades gracefully to Postgres.
4. **Cloudflare R2** for all uploaded media (logos, attachments, doc images). Presigned uploads; keys in Postgres.
5. **OIDC SSO + SMTP single-use invites.** No self-serve signup. Domain allowlist / invite links (Phase 1) are **additional gated ways to receive an invite**, never open signup: a domain match or invite link still creates a user only after OIDC succeeds and the workspace policy allows it (§Phase 1.3).
6. **BlockSuite + Yjs + Hocuspocus** is the only rich-text/doc surface (issue descriptions, docs, templates, project updates may use Markdown **only** where the existing `issue-description.tsx`/`markdown.tsx` path already does).
7. **Append-only `audit_logs`**: every new mutation in Part B writes an audit event via `recordAudit` (`@cline/integrations` `fanout.ts`) — never UPDATE/DELETE audit rows.
8. **Docker Compose + Nginx** deploy; no Cloudflare Workers.
9. **Public publish** stays isolated static snapshots; no shared React tree with the authenticated app.
10. **Dark theme only** for now (multi-theme is a documented future item, not built).
11. **Deferred explicitly:** full code-review workflows (MR linking is *linking only*), GraphQL API, multi-platform importers beyond Jira + Linear, Agent Session streaming UI + staleness state machine (Agents v2), Linear workspace URL & region settings, Linear's agent personalization settings in preferences.

## §B.1 Verified Repository Map (2 Dec 2026)

> The monorepo is `pnpm` + moon. `pnpm-workspace.yaml` = `apps/*`, `services/*`, `packages/*`. **There is no `apps/sync` or `apps/mcp`** — they are `services/sync` (`@cline/sync`, Hocuspocus) and `services/mcp` (`@cline/mcp`). Use these real paths.

```
apps/web/                         Next.js 15 (app router) — package "web"
  src/app/(app)/{page.tsx, layout.tsx, projects/, views/, search/, docs/{page,layout,[id]/page}.tsx, settings/invites/page.tsx}
  src/app/api/{auth/[...oidc], issues/[id]/comments[/[commentId]], realtime/token, uploads/{blob,presign}, webhooks/{github,betterstack}}/route.ts
  src/app/{login/page.tsx, p/[slug]/route.ts, layout.tsx, globals.css}
  src/components/{docs, editor, kanban, settings, shell/app-shell.tsx, workspace, ui(shadcn local)}
  src/lib/{actions.ts (server actions, ~11k), auth.ts, redis.ts}   src/middleware.ts
services/sync/src/index.ts        Hocuspocus server (@cline/sync)
services/mcp/src/index.ts         MCP server, STDIO + HTTP /mcp (@cline/mcp)
packages/db/src/
  client.ts index.ts migrate.ts migrate-cli.ts seed.ts view.ts
  schema/{enums,auth,docs,workspace,issues,media,audit,index}.ts
  queries/{access,auth,comments,docs,issue-comments,issues,media,publish,search,workspace}.ts
  sql/0001_init … 0006_issue_comments.ts      (hand-written SQL strings, registered in migrate.ts MIGRATIONS[])
packages/config/src/{constants.ts, env.ts, index.ts}    (+ with-root-env.mjs)
packages/helpers/src/{audit,channels,crypto,fractional-index,keyboard,yjs-text,index}.ts
packages/integrations/src/{betterstack,discord,fanout,github,oidc,r2,smtp,index}.ts
packages/cache/src/{index,keys,pubsub,redis,tcp}.ts
packages/ui/src/{cn.ts, tokens.css, index.ts, components/{avatar,badge,button,command-palette,command,dialog,drawer,dropdown-menu,kanban,popover,scroll-area,select,separator,sheet,tooltip}.tsx}
infra/nginx/nginx.conf   docker-compose.yml   .env.example
```

**Existing tables** (`packages/db/src/schema`): `users` (role `admin|member`), `sessions`, `invites` (auth.ts); `folders`, `docs`, `doc_yjs_snapshots`, `public_snapshots`, `doc_permissions` (docs.ts); `teams` (name, key, color), `boards`, `projects` (status/health/priority text, leadId, targetDate), `issue_views` (workspace.ts); `cycles` (no team yet), `labels` (unique name — already global), `issues` (state enum `workflow_state`, `points`, single `projectId`, `cycleId`, `externalKey`, …), `issue_labels`, `issue_comments` (issues.ts); `media_objects` (media.ts); `audit_logs` (audit.ts).

## §B.2 Cross-Cutting Engineering Conventions (apply to every phase)

**DB**
- New migration = new file `packages/db/src/sql/00NN_<name>.ts` exporting `migrationNNNN` (idempotent SQL: `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`); register it in `packages/db/src/migrate.ts` `MIGRATIONS[]`. Mirror in a Drizzle schema file under `schema/` and export from `schema/index.ts`. **Additive only** — never drop/rename existing columns or tables; backfill within the migration.
- Query modules live in `packages/db/src/queries/<domain>.ts` and are re-exported in `packages/db/src/index.ts`. No SQL inside `apps/web` routes.
- New enums/constants go in `packages/config/src/constants.ts` (single source), mirrored via `schema/enums.ts` or plain `text` + CHECK where values may grow.
- Next migration numbers start at **0007**. Planned map: 0007 workspace, 0008 members/invite links/teams, 0009 preferences/notifications, 0010 issue-core, 0011 templates/labels, 0012 projects/initiatives/views, 0013 workflows/releases/sprints/cycles (sprints dropped in 0018), 0014 inbox/announcements/repo-sync, 0015 security/connectors, 0016 api/oauth/agents, 0017 usage/import-export, 0018 initiative-recurrence (Phase 9). (Numbers may shift; keep order.)

**API / app**
- Mutations: server actions in `apps/web/src/lib/actions/<domain>.ts` (split the existing monolithic `lib/actions.ts` into a folder with a re-exporting `actions/index.ts`; keep existing imports working). External/REST: `apps/web/src/app/api/...` `route.ts`.
- Authorization helper `requireUser()` / `requireAdmin()` in `apps/web/src/lib/auth.ts` (extend; do not fork). Suspended users are rejected centrally there and in `middleware.ts`, `services/sync` auth and `services/mcp` auth.
- Every route validates input with `zod`.
- Every mutation → `recordAudit(...)` + (where relevant) Redis Pub/Sub invalidation via `@cline/cache` (must no-op when Redis is down).

**UI**
- New primitives go into `packages/ui/src/components/*` and are exported from `packages/ui/src/index.ts`; follow `tokens.css` dark tokens (Circle/Linear density). Icons: `lucide-react`.
- Pages are server components; interactive parts are `"use client"` leaf components under `apps/web/src/components/<domain>/`.

**MCP-Everything Principle (apply to all phases, 1–9)**
- **Full MCP parity:** Every feature and every integration across Cline must be exposed through MCP servers (`services/mcp`) for external clients—surfacing every possible read, write, query, workflow, and integration capability, never a limited subset.
- **Per-phase obligation:** Whenever a phase adds a domain entity, workflow action, setting, or integration (Phases 1–9), it must expose the full corresponding MCP tool/resource surface in `services/mcp` with matching `zod` validation, `requireUser()`/`requireAdmin()` authorization, and audit logging.
- **Phase 6 & Phase 7 emphasis:** Phase 6 (Security, Connected Accounts / MCP Connectors) and Phase 7 (Public REST API, OAuth Apps, Authorized Apps & Agents v1) must ensure full-surface MCP exposure for both outbound connected integrations and inbound client/agent access with scoped auth.

**Verification baseline (every phase):** `pnpm install` · `pnpm build:packages` · `pnpm typecheck` · `pnpm db:migrate` (twice — idempotent) · manual smoke of changed pages · existing flows (board, docs, comments, webhooks, MCP tools, `/p/[slug]`) still work · `git grep -n tenant_id` returns nothing · commit on `main`.

**Local-environment safety rules for agents**
- A `next dev` (port 3000), `@cline/sync` (1234) and MCP dev server may be running — **do not kill them and do not run `next build` inside `apps/web`** (it clobbers `.next`). Use `pnpm typecheck` and `pnpm build:packages`.
- Never touch `~/.grok` or any credentials; never commit `.env`.
- Don't rewrite unrelated dirty files; stage only files you changed.

## §B.3 Linear UI Reference Patterns (from owner's 6 EnvSync Cloud screenshots) — BINDING IA

These are the exact visual/IA targets. Adapt names to Cline (single workspace). Where a screenshot item is an existing/future feature, the phase that delivers it is noted. Ship the **navigation shell + settings rail in Phase 1** with every link present; links to features not yet built render a clean "Coming in Phase N" empty state (never a 404).

### R1 — Left Sidebar IA (`apps/web/src/components/shell/app-shell.tsx`, split into `components/shell/{sidebar,workspace-menu,nav-item,team-tree}.tsx`)
1. **Top org header**: workspace **logo + editable workspace name** (dropdown menu: Settings, Invite members, Sign out — no workspace switching), plus **Search** icon button (opens `Cmd+K` palette) and **Compose** icon button (new issue, shortcut `C`). Replaces the static client logo and `"client"` text. Name/logo come from `workspace_settings` (Phase 1).
2. **Primary nav**: `Pulse` (workspace activity digest — Phase 5 minimal feed), `Inbox` (**unread count badge**, Phase 5), `My issues`, `Reviews` (open linked MRs/PRs touching me — linking only, Phase 5), `Documents`, `Agent` (issues delegated to agents / agent activity — Phase 7).
3. **Workspace section** (collapsible): `Projects`, `Views`, `Automations` (placeholder list for rules/webhooks: Discord project hooks, branch auto-link — Phase 5), `More` (popover: Initiatives, Cycles, Releases, Labels, Templates, Media, Usage).
4. **Your teams** (collapsible tree): each team expands to `Home` (team overview), `Issues` (board/list), `Projects`, `Views`; sub-teams nest under parents (Phase 1). Team row has hover `•••` (team settings) and shows team icon/color.
5. **Try / bottom section**: `Initiatives`, `Cycles` entries (hidden once the features ship fully in More → pinned here as in screenshot); bottom user menu (avatar + name, sign-out, `?` shortcuts).
6. Collapsible sections persist open/closed state per user (`user_preferences.ui_state` jsonb, Phase 2; local storage until then). On `/docs` the existing POLISH_PLAN rule (compact rail) still applies.

### R2 — Documents View (per team or project) (Phase 3)
- Route `/teams/[key]/docs` and `/projects/[id]/docs`; **tabs**: `Overview`, `Documents`, `Automations`, `Members`.
- Documents tab: collapsible **groups** (project / folder) each with **doc count** and a `+` (new doc) button; table columns **Name**, **Created**, **Last edited**, **Owner** (avatar + name). Backed by existing `folders`/`docs` plus new `docs.project_id`/`docs.team_id` scoping columns (Phase 3).

### R3 — Projects Table (`/projects`, `/teams/[key]/projects`) (Phase 4)
Columns: **Name** (colored icon + title + *active milestone chip*), **Health** (`On track`/`At risk`/`Off track`/`No updates`), **Priority** (bars icon), **Lead** (avatar + name), **Target date**, **Issues** (count), **Status** (% completion ring + mini sparkline of daily completed-issue counts). Sortable/filterable; row click → project page (Overview / Issues / Documents / Updates).

### R4 — Inbox + Full-Page Issue View (Phases 3 & 5)
- **Issue page** `/issues/[key]` (e.g. `CLN-161`): breadcrumb `Team › CLN-161 Title`; editable title; BlockSuite/Markdown description; `+ Add sub-issues` (parent/child); **Resources** section (linked MRs/PRs, links, attachments from media manager); **Activity** feed (chronological) + comment composer (honours the "send comments on" preference); right **Properties** sidebar: Status, Team, Priority, Assignee (+ Delegate for agents, Phase 7), Estimate, Due date, Labels, Project + Milestone, Cycle, Sprint, Release, Related.
- **Inbox** `/inbox`: split view — tabs **Priority / Other**; left list = unread notifications, PR/MR reviews, due-soon issues, webhook events; right pane renders the **same full-page issue component** (shared `components/issues/issue-view.tsx`) in embedded mode; unread badge in sidebar; keyboard `j/k`, `e` (mark done), `u` (unread).

### R5 — Settings Left Rail & Pages (`/settings/*`) (Phase 1 shell; pages land per phase)
Layout `apps/web/src/app/(app)/settings/layout.tsx` with a left rail (admin-only groups hidden for members):

| Group | Items (route → delivering phase) |
|-------|-----------------------------------|
| **Personal** | Preferences `/settings/account/preferences` (P2), Profile `/settings/account/profile` (P2), Notifications `/settings/account/notifications` (P2 prefs, P5 delivery), Security & access `/settings/account/security` (P6), Connected accounts `/settings/account/connections` (P6) |
| **Issues** | Labels `/settings/issues/labels` (P3), Templates `/settings/issues/templates` (P3) |
| **Projects** | Labels `/settings/projects/labels` (P4), Templates `/settings/projects/templates` (P4), Statuses `/settings/projects/statuses` (P4), Updates `/settings/projects/updates` (P4/P5 Discord webhook) |
| **Features** | Initiatives `/settings/features/initiatives` (P4), Documents `/settings/features/documents` (P3, includes document templates), Releases `/settings/features/releases` (P4), Emojis `/settings/features/emojis` (P2 custom emoji upload to R2) |
| **Integrations** | All integrations `/settings/integrations` (P5), GitHub `/settings/integrations/github` (P5) |
| **Administration** | Workspace `/settings/administration/workspace` (P1), Teams `/settings/administration/teams` (P1), Members `/settings/administration/members` (P1), Permissions `/settings/administration/permissions` (P1 role matrix; P3+ extended), Security `/settings/administration/security` (P6), MCP connectors `/settings/administration/mcp` (P6), API `/settings/administration/api` (P7), Applications `/settings/administration/applications` (P7), Usage & limits `/settings/administration/usage` (P8), Import & export `/settings/administration/import-export` (P8) |

Page specifics from the screenshots:
- **Preferences** fields (exact, in this order): Default home view · Display names (full name / first name) · First day of the week · Convert text emoticons into emojis (toggle) · Send comments on (`Enter` / `Shift+Enter` / `Cmd+Enter`) · Font size · Use pointer cursors · Underline links · Disable animated images & emoji · Interface theme (**Dark only — selector disabled with "More themes coming"**) · Diagram style (Mermaid / UML). Skip Linear's agent/AI preferences.
- **Workspace** page: Logo (**256×256** upload/crop → R2) · Name (editable) · **First month of fiscal year** + Time zone · Member onboarding / Announcements (email-domain allowlist, invite links, approved events, announcement channel) · **Danger zone** (export data link, delete-workspace **disabled/hidden** in single-org — show only "Export workspace data" and "Transfer ownership"). **Skip** workspace URL and Region.
- **Teams** page: filterable table — Name + **shortcode** chip, Description, **Visibility** (Public/Restricted/Private), Members (avatar stack/count), Issues count, Created; **Create team** button (dialog). Sub-team indentation under parents.
- Members page: table with role, status (Active / Suspended / Invited), last seen, row actions (change role, suspend/unsuspend, remove).

---

## §B.4 Phase Overview & Order

| # | Phase | Delivers |
|---|-------|----------|
| **1** | **Workspace Foundation: Navigation Shell, Org Settings, Members, Invite Links, Teams & Sub-teams** | R1 sidebar, R5 settings shell, workspace name/logo/time zone/fiscal year, member suspend/remove, email-domain whitelist, approved events, invite links, team mgmt + sub-teams, permissions page |
| **2** | **User Preferences, Profile, Notification Settings & UI Polish** | Preferences page, dark-only theme, Mermaid/UML diagram styles, Twemoji + frimousse, custom emojis, profile, notification preferences |
| **3** | **Full-Page Issues, Labels, Templates & Docs Scoping** | `/issues/[key]` full page, estimates, multi-project links, relations, sub-issues, activity feed, global labels, issue + document templates, team/project documents view |
| **4** | **Projects, Initiatives, Views, Workflows, Releases, Sprints & Cycles** | Projects table + status workflow + updates, Initiatives, saved views, per-project workflow pipelines, releases, sprints, cycles |
| **5** | **Inbox, Notifications, Announcements & GitHub/Repo Sync** | Split inbox, notification delivery, announcements, branch auto-link, repo↔board sync, MR/PR linking, Discord project webhooks, Pulse/Reviews/Automations |
| **6** | **Security, Connected Accounts (MCP Connectors), Media Manager** | Passkeys, personal API keys, device sessions, MCP connectors (**must-have**), GitHub/Calendar connections, media manager |
| **7** | **Public REST API, OAuth Apps, Authorized Apps & Agents v1** | `/api/v1`, OAuth platform, authorized-apps page (**good-to-have**), delegate field, agent scopes, webhook + MCP actions |
| **8** | **Usage Metrics, JSON Export, Jira/Linear Importers & Hardening** | Usage dashboard, full JSON export, Jira + Linear importers, parity audit |
| **9** | **Recurring / Scheduled Initiatives** (backlog; after Phase 8) | Optional recurrence toggle on an initiative, cadence + title pattern, structure copy from parent, pause/resume, idempotent worker, MCP tools, Linear-faithful next-run indicator |

Each phase section lists: **Scope → DB → Packages → apps/web → services → Verification → Commit message**.

---

## §B.5 PHASE 1 — Workspace Foundation

**Goal:** a Linear-faithful app shell (R1) and the full `/settings` skeleton (R5) with the Administration pages for Workspace, Teams (+ sub-teams), Members, Invite links and Permissions fully working.

### 1.1 DB (`packages/db`)
Migration **`sql/0007_workspace_settings.ts`** + **`sql/0008_members_teams.ts`** (register both in `migrate.ts`); Drizzle schema in new `schema/settings.ts` (export from `schema/index.ts`) and edits to `schema/auth.ts`, `schema/workspace.ts`.

- `workspace_settings` — **singleton** (`id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1)`): `name text NOT NULL DEFAULT 'Cline'`, `logo_media_id uuid REFERENCES media_objects(id) ON DELETE SET NULL`, `logo_key text`, `timezone text NOT NULL DEFAULT 'UTC'` (IANA, validated with `Intl.supportedValuesOf('timeZone')`), `fiscal_year_start_month smallint NOT NULL DEFAULT 1 CHECK (1..12)`, `allowed_email_domains text[] NOT NULL DEFAULT '{}'`, `domain_policy text NOT NULL DEFAULT 'restrict_invites'` (`restrict_invites` | `off`), `approved_events text[] NOT NULL DEFAULT '{}'` (event types permitted to fan out to external channels — see 1.4), `announcement_channel_enabled boolean DEFAULT true`, `updated_by`, `updated_at`. Seed the row in the migration (`INSERT … ON CONFLICT DO NOTHING`).
- `users`: add `status text NOT NULL DEFAULT 'active'` (`active|suspended`), `suspended_at timestamptz`, `suspended_by uuid`, `suspend_reason text`, `last_seen_at timestamptz`. **Never delete users** on suspend/remove: "remove" = soft-remove (`status='removed'`, `removed_at`) so `created_by`, comments, audit and activity attribution persist; sessions are deleted on suspend/remove.
- `invites`: add `role member_role NOT NULL DEFAULT 'member'`, `team_ids uuid[] NOT NULL DEFAULT '{}'`, `revoked_at timestamptz`.
- **`invite_links`**: `id`, `token_hash text UNIQUE`, `label text`, `role member_role DEFAULT 'member'`, `team_ids uuid[]`, `max_uses int NULL`, `use_count int DEFAULT 0`, `expires_at timestamptz NULL`, `revoked_at`, `created_by`, `created_at`. Raw token (`cln_inv_…`) is shown once at creation and only its hash is stored; "Copy link" on an existing link **rotates** the token (old URL stops working) — no reversible storage.
- `invite_link_redemptions`: `link_id`, `user_id`, `redeemed_at`.
- `teams` (existing: `id,name,key,color,created_at`): **`key` IS the shortcode** (uppercase `[A-Z][A-Z0-9]{1,5}`, unique). Add `description text DEFAULT ''`, `icon text`, `visibility team_visibility NOT NULL DEFAULT 'public'` (`public|restricted|private`), `parent_team_id uuid REFERENCES teams(id) ON DELETE SET NULL`, `depth smallint NOT NULL DEFAULT 1 CHECK (depth BETWEEN 1 AND 5)`, `inherit jsonb NOT NULL DEFAULT '{"workflow":false,"labels":false,"cycles":false,"estimates":false}'`, `created_by`, `archived_at`.
- **`team_members`**: `team_id`, `user_id`, `role text DEFAULT 'member'` (`lead|member`), `created_at`, PK(team_id,user_id).
- Add enum value `workspace` to `media_owner_type` (`ALTER TYPE … ADD VALUE IF NOT EXISTS`, in its own statement; mirror in `MEDIA_OWNER_TYPES`).
- Backfill: every existing user becomes a member of every existing team (preserve current visibility behaviour); existing teams → visibility `public`, depth 1.

### 1.2 Packages
- `@cline/config` `constants.ts`: `TEAM_VISIBILITY = ["public","restricted","private"]`, `USER_STATUS = ["active","suspended","removed"]`, `MAX_TEAM_DEPTH = 5`, `DOMAIN_POLICIES`, `APPROVED_EVENT_TYPES` (initial: `issue.created`, `issue.state_changed`, `project.status_changed`, `project.update_created`, `member.invited`, `member.suspended`, `webhook.github`, `webhook.betterstack`), `TEAM_KEY_REGEX`, `INVITE_LINK_COOKIE = "cline_invite_link"`. Extend `MEDIA_OWNER_TYPES` with `"workspace"`. Env: none new.
- `@cline/db` new query modules: `queries/settings.ts` (`getWorkspaceSettings`, `updateWorkspaceSettings` — also invalidates Redis key `workspace:settings`), `queries/members.ts` (`listMembers`, `setMemberRole`, `suspendMember`, `unsuspendMember`, `removeMember`, guard: cannot suspend/remove the last active admin or yourself), `queries/invite-links.ts` (`createInviteLink`, `listInviteLinks`, `revokeInviteLink`, `redeemInviteLink`), extend `queries/auth.ts` (`createInvite` validates domain policy; login path rejects `status!='active'`), `queries/teams.ts` (`createTeam` with parent/depth validation, `updateTeam`, `moveTeam` (cycle + depth ≤5 check), `listTeamTree`, `listTeamsForUser` honouring visibility: public = all members; restricted = visible to parent-team members + members; private = members only; admins see all, `addTeamMember`, `removeTeamMember`). Move/replace `createTeam/listTeams` in `queries/workspace.ts` by re-exporting from `teams.ts` (don't break `listWorkspace`).
- `@cline/cache`: `keys.ts` add `workspaceSettings()`; settings read-through cache with Postgres fallback.
- `@cline/helpers`: `src/domain.ts` (`normalizeDomain`, `emailAllowed(email, domains)`), `src/team-tree.ts` (`buildTree`, `assertDepth`, `inheritedSettings`), `src/image.ts` (client-side crop-to-256×256 util is in apps/web; server validate MIME/size ≤ 2MB).
- `@cline/integrations`: `r2.ts` ensure `presign` supports owner type `workspace` and public/served logo URL via `/api/media/[id]` redirect (signed GET) — **no public bucket required**; `smtp.ts` invite template includes workspace name.
- `@cline/ui` **new primitives** (shadcn/Radix style, dark tokens): `input`, `textarea`, `label`, `switch`, `checkbox`, `tabs`, `table`, `badge` variants, `avatar-stack`, `toast`/`sonner`-style `Toaster` (own minimal impl, no new dep), `alert-dialog`, `form-row` (label + description + control, Linear settings rows), `empty-state`. Export from `index.ts`.

### 1.3 apps/web
**Shell (R1)** — rewrite `components/shell/app-shell.tsx` into `components/shell/{app-shell,sidebar,workspace-menu,team-tree,nav-item}.tsx`:
- Header = `<WorkspaceMenu>`: logo (R2 via `/api/media/[id]`, fallback initials tile) + workspace **name** (from `workspace_settings`, **admins can click-to-edit inline**, Enter saves via `updateWorkspaceNameAction`), Search button (opens palette), Compose button (opens new-issue dialog; `C`). Remove the static client logo and literal `"client"` text.
- Nav groups exactly per R1 (Pulse, Inbox+badge, My issues, Reviews, Documents, Agent; Workspace: Projects, Views, Automations, More; Your teams tree; Try: Initiatives, Cycles). Unbuilt destinations are real routes rendering `<EmptyState>` ("Arrives in Phase N") — create stub pages: `/pulse`, `/inbox`, `/my-issues`, `/reviews`, `/agent`, `/automations`, `/initiatives`, `/cycles`, `/teams/[key]/{home,issues,projects,views}`.
- Team tree reads `listTeamTree()` (sub-teams nested, collapse state in `localStorage` key `cline.sidebar.v1`). Team `Issues` → existing board filtered by team.
- Suspended users: `middleware.ts` + `requireUser()` redirect to `/suspended` page (static, no data).

**Settings (R5)** — `app/(app)/settings/layout.tsx` (left rail per R5 table; admin groups hidden for non-admins; active highlight via `usePathname`), `settings/page.tsx` redirects to `/settings/account/preferences` (stub until P2). Move current `settings/invites` page into Members page (keep a redirect from `/settings/invites`).
- `administration/workspace/page.tsx` + `components/settings/workspace-form.tsx`: Logo (file input → client crop/resize **256×256** PNG → presign (`/api/uploads/presign`, owner `workspace`) → PUT to R2 → `setWorkspaceLogoAction`; remove/replace), Name, Time zone (searchable select), First month of fiscal year (select Jan–Dec), **Member onboarding**: email-domain whitelist chips + `domain_policy` switch, **Approved events** checklist (`approved_events`), announcements channel toggle, Danger zone (Export workspace data → link to P8 page; no delete). **No URL, no Region fields.**
- `administration/members/page.tsx`: table (avatar+name/email, role select, status badge, teams, last seen); actions menu: Change role · **Suspend/Unsuspend** (reason dialog; kills sessions; blocks OIDC login, Hocuspocus token mint, MCP session mapping) · **Remove** (soft); `Invite members` dialog (emails + role + teams → SMTP single-use invites; domain policy enforced with clear error) · pending invites list (resend/revoke) · **Invite links** card: create (label, role, expiry, max uses), copy, revoke, usage count.
- `app/join/[token]/page.tsx` (public): validates link (not expired/revoked/exhausted) → sets `cline_invite_link` cookie → redirects to OIDC login; `api/auth/[...oidc]` callback consumes the cookie exactly like the single-use invite flow (creates user only after successful OIDC; increments `use_count` transactionally; domain policy re-checked). **Still no open signup**: no link ⇒ no entry.
- `administration/teams/page.tsx`: filterable table (Name + shortcode chip, Description, Visibility, Members, Issues, Created) + **Create team** dialog (name, shortcode auto-suggested from name, visibility, description, parent team). `administration/teams/[key]/page.tsx`: General (edit name/shortcode/visibility/description/icon/color), Members (add/remove, lead), **Sub-teams** (tree + "Move under…" with depth ≤5 validation), Inheritance toggles (workflow/labels/cycles/estimates).
- `administration/permissions/page.tsx`: read-only role matrix (admin vs member vs team visibility rules) + link to who is admin; admins can promote/demote (guards as above).
- Server actions in new `apps/web/src/lib/actions/{workspace,members,invite-links,teams}.ts` (+ split `lib/actions.ts` into `lib/actions/{issues,docs,index}.ts` re-exports — **mechanical move only**).
- `app/api/media/[id]/route.ts`: authenticated 302 to short-lived presigned GET (used for logo, later avatars/emojis).
- Audit events: `workspace.updated`, `member.suspended|unsuspended|removed|role_changed`, `invite.created|revoked`, `invite_link.created|revoked|redeemed`, `team.created|updated|moved|archived`, `team.member_added|removed`.

### 1.4 "Approved events" semantics
`approved_events` is the allow-list consulted by `@cline/integrations` `fanout.ts` before pushing an audit/notification event to **external** channels (Discord/email/Slack). Empty list ⇒ default approved set (current behaviour preserved). In-app/audit storage is never filtered.

### 1.5 services
- `services/sync`: token verification already uses `/api/realtime/token`; `requireUser` blocks suspended users, and sync's DB-user lookup (if present) must also check `status='active'`.
- `services/mcp`: no tool changes; add `list_teams` tool (returns tree + shortcode) for parity.

### 1.6 Verification (Phase 1)
- [ ] `pnpm build:packages && pnpm typecheck` clean; `pnpm db:migrate` ×2 clean.
- [ ] Sidebar matches R1 (header logo+name+search+compose; all nav groups; team tree with sub-teams; Try section). Static client logo/`"client"` text gone.
- [ ] Admin edits workspace name inline → sidebar updates; logo upload resizes to 256×256, stored in R2 (`media_objects` row, owner `workspace`), renders in sidebar.
- [ ] Time zone + fiscal-year month persist. No URL/Region fields exist.
- [ ] Domain whitelist: inviting `x@other.com` is rejected when `domain_policy='restrict_invites'` and domains are set; allowed domain succeeds.
- [ ] Suspend → target's sessions deleted, login blocked, `/api/realtime/token` 403, historical issues/comments still show their name; Unsuspend restores. Cannot suspend/remove self or last admin.
- [ ] Invite link: create → `/join/<token>` → OIDC → user created once; expired/revoked/maxed links refuse; revoke works; `use_count` increments.
- [ ] Teams: create with name/shortcode/visibility; duplicate shortcode refused; sub-team depth 6 refused; cycle refused; private team hidden from non-members in tree.
- [ ] Every Settings rail link resolves (no 404). `git grep -n tenant_id` empty. Existing board/docs/comments/webhooks/MCP smoke OK.
- **Commit:** `feat(phase-1): workspace shell, org settings, members, invite links, teams & sub-teams`

---

## §B.6 PHASE 2 — User Preferences, Profile, Notification Settings & UI Polish

### 2.1 DB — `sql/0009_preferences.ts`, `schema/preferences.ts`
- **`user_preferences`** (PK `user_id`): `display_name_mode` (`full|first`), `first_day_of_week smallint` (0=Sun, 1=Mon, 6=Sat), `default_home_view` (`my_issues|inbox|active_team|projects|docs|pulse`), `convert_emoticons bool DEFAULT true`, `comment_send_key` (`enter|shift_enter|cmd_enter`, default `cmd_enter`), `font_size` (`small|default|large`), `pointer_cursors bool DEFAULT false`, `underline_links bool DEFAULT false`, `disable_animated bool DEFAULT false`, `theme text NOT NULL DEFAULT 'dark' CHECK (theme='dark')` (**dark only; future multi-theme = loosen CHECK**), `diagram_style` (`mermaid|uml`), `ui_state jsonb DEFAULT '{}'` (sidebar collapse etc.), `updated_at`.
- **`notification_preferences`**: `user_id`, `event_type` (`mention|assignment|status_change|comment|project_update|announcement|due_date|pr_review|team_update`), `in_app bool`, `email bool`, `slack bool`, PK(user_id,event_type).
- **`user_notification_settings`** (PK user_id): `quiet_hours_enabled`, `quiet_start time`, `quiet_end time`, `quiet_tz`, `digest` (`off|daily|weekly`), `digest_hour smallint`, `slack_webhook_enc text` (optional, encrypted; Phase 6 crypto helper — until then store plaintext-blocked: field present but UI hidden), `updated_at`.
- **`custom_emojis`**: `id`, `shortcode text UNIQUE` (`[a-z0-9_]+`), `media_id`, `created_by`, `created_at` (images in R2, owner type `workspace`).
- `users`: ensure `name`, `avatar_url` editable; add `users.timezone text` (nullable, personal override).
- Seed defaults lazily (`getPreferences` upserts defaults; no backfill needed).

### 2.2 Packages
- `@cline/config`: enums for all options above (`DISPLAY_NAME_MODES`, `COMMENT_SEND_KEYS`, `FONT_SIZES`, `DIAGRAM_STYLES = ["mermaid","uml"]`, `HOME_VIEWS`, `NOTIFICATION_EVENTS`, `DIGEST_FREQUENCIES`). `THEMES = ["dark"] as const`.
- `@cline/db` `queries/preferences.ts` (`getPreferences`, `updatePreferences`, `getNotificationPrefs`, `setNotificationPref`, `getNotificationSettings`), `queries/emojis.ts`.
- `@cline/helpers`: `display-name.ts` (`formatDisplayName(user, mode)`), `emoticons.ts` (`:)` → 🙂 map + `convertEmoticons`), `week.ts` (`weekStart(date, firstDay)`), `keyboard.ts` extended with send-key matcher `matchSendKey(event, pref)`.
- `@cline/ui`: `Select`/`Switch` reuse; new `emoji.tsx` (`<Emoji char|shortcode />` → Twemoji `<img>` svg, honours `disable_animated`), `emoji-picker.tsx` wrapping **frimousse** (headless, styled with tokens, search + skin tones + custom emojis section), CSS in `tokens.css` driven by `html[data-font-size]`, `html[data-pointer-cursors]`, `html[data-underline-links]`, `html[data-reduce-motion]`.
- **Approved deps (A4):** `@twemoji/api` (jdecked fork; self-host SVGs under `apps/web/public/twemoji/` or configure `base`), `frimousse`, `mermaid`. (If `frimousse` proves incompatible, fallback to `emoji-picker-react@5` — document in commit.)

### 2.3 apps/web
- `app/(app)/layout.tsx`: server-load prefs → `<PreferencesProvider>` (`components/providers/preferences-provider.tsx`) sets `data-*` attributes on `<html>` and exposes `usePreferences()`. Theme forced `dark` (no toggle).
- Pages (Personal group of R5): `settings/account/preferences/page.tsx` — **exact fields and order from R5** (Default home view, Display names, First day of the week, Convert text emoticons into emojis, Send comments on, Font size, Use pointer cursors, Underline links, Disable animated images & emoji, Interface theme [dark only; disabled select + "More themes coming soon"], **Diagram style: Mermaid | UML**). Autosave on change with toast. No agent/AI preference rows.
- `settings/account/profile/page.tsx`: display name, avatar upload (R2 via presign), time-zone override, email (read-only).
- `settings/account/notifications/page.tsx`: matrix of event toggles × channels (In-app / Email / Slack), Quiet hours (start/end/tz), Digest frequency + hour. (Delivery implementation in Phase 5.)
- `settings/features/emojis/page.tsx` (admin): upload custom emoji (shortcode + image ≤ 128 KB), list/delete.
- **Applying prefs:** `/` home redirect honours `default_home_view`; `components/kanban/issue-comments.tsx` + new composers use `matchSendKey`; `components/kanban/markdown.tsx` runs `convertEmoticons` on input (client, only when enabled) and renders emojis via `<Emoji>`; user names rendered via `formatDisplayName` everywhere (board cards, comments, members).
- **Emoji replacement:** rewrite `components/docs/emoji-picker.tsx` on frimousse; every place emojis render (doc icons, folder icons, titles, comments, project icons) uses `<Emoji>` so **OS-native emoji glyphs are never relied on**. BlockSuite emoji in docs: add CSS font-face `Twemoji Mozilla`-style COLR fallback or post-process via `twemoji.parse` on read-only views; editor content keeps native codepoints in the doc, rendering is swapped.
- **Diagrams:** `components/markdown/diagram.tsx` (client, lazy `import("mermaid")`) renders fenced ```` ```mermaid ```` and ```` ```uml ```` blocks. `diagram_style=mermaid` → Mermaid dark theme variables from tokens. `diagram_style=uml` → UML-conventional rendering: map ```` ```uml ```` / `classDiagram` / `sequenceDiagram` / `stateDiagram-v2` / `flowchart` to a strict "UML" theme (monochrome strokes, sharp corners, stereotype/«» labels, `classDiagram` notation) via a preset `themeVariables` + `themeCSS`. No external PlantUML server. Sanitised (`securityLevel: "strict"`); errors show source with a message.
- `/settings/account/*` routes also redirect-safe from `/settings`.

### 2.4 Verification (Phase 2)
- [ ] Each preference persists and takes effect without reload: font size, pointer cursors, underline links, reduce motion, display names, first day (used by date inputs from Phase 3 on), send-key in comment composer (all 3 modes), emoticon conversion, default home view redirect.
- [ ] Theme is dark only; select disabled; DB CHECK rejects other values.
- [ ] A Mermaid flowchart and a UML class diagram render in markdown in both styles; invalid diagram doesn't crash page.
- [ ] Twemoji images render in doc icons, comments, picker; no OS-native emoji glyphs in app chrome; custom emoji upload works (R2) and appears in picker.
- [ ] Notification prefs matrix + quiet hours + digest persist.
- [ ] Typecheck/migrations baseline.
- **Commit:** `feat(phase-2): preferences, profile, notification settings, twemoji + frimousse, mermaid/uml diagrams`

---

## §B.7 PHASE 3 — Full-Page Issues, Labels, Templates & Docs Scoping

### 3.1 DB — `sql/0010_issue_core.ts`, `sql/0011_labels_templates.ts`; `schema/issues.ts` edits + new `schema/issue-core.ts`, `schema/templates.ts`
- `issues` add: `team_number int` (per-team sequence, `UNIQUE(team_id, team_number)`; backfill from existing `number` order per team; **legacy `CLN-<number>` keys remain resolvable** — `parseIssueKey` accepts `[A-Z]{2,6}-\d+` and falls back to global `number`), `parent_id uuid REFERENCES issues(id) ON DELETE SET NULL`, `due_date date`, `estimate numeric` (replaces/aliases existing `points`; keep `points` in sync), `completed_at`, `canceled_at`, `trashed_at`.
- `teams` add `estimate_scale text DEFAULT 'points'` (`none|points|fibonacci|tshirt|linear`), `issue_seq int DEFAULT 0` (for `team_number`).
- **`issue_projects`**: `issue_id`, `project_id`, `milestone_id` (nullable; FK arrives Phase 4 — plain uuid now), `is_primary bool`, `created_at`, PK(issue_id,project_id). `issues.project_id` stays as the **primary project** mirror (keep board code working); all other linked projects only in this table. Backfill from existing `issues.project_id`.
- **`issue_relations`**: `id`, `issue_id`, `related_issue_id`, `type` CHECK in (`related`,`blocks`), `created_by`, `created_at`, UNIQUE(issue_id,related_issue_id,type). `blocked_by` is the **inverse of `blocks`** (store one row; UI shows both ends). Reject self-links and `blocks` cycles (detect via recursive CTE).
- **`issue_activity`** (append-only like audit): `id`, `issue_id`, `actor_id` (user), `actor_app_id` (nullable, Phase 7), `type` (`created|title|description|state|priority|assignee|estimate|due_date|label_added|label_removed|project_added|project_removed|relation_added|relation_removed|parent|cycle|release|comment|link_added|branch_linked|pr_linked|delegate`), `from_value jsonb`, `to_value jsonb`, `created_at`; index (issue_id, created_at).
- **`issue_resources`**: `id`, `issue_id`, `kind` (`link|attachment|pr|branch`), `title`, `url`, `media_id`, `created_by`, `created_at`.
- `labels` (already global, `name` unique): add `description text`, `parent_id uuid` (label groups), `scope text DEFAULT 'issue'` (`issue|project`), `archived_at`; relax unique to `(scope, lower(name))`. `labels` are **workspace-global** — usable on any issue/board/team (no team scoping required; optional `team_id` nullable for team-only labels).
- **`issue_templates`**: `id`, `name`, `description`, `team_id` (null = workspace), `title_template text`, `body_md text`, `label_ids uuid[]`, `defaults jsonb` (`{state,priority,estimate,assigneeId,projectId,dueOffsetDays}`), `created_by`, `archived_at`, timestamps.
- **`doc_templates`**: `id`, `name`, `description`, `icon`, `team_id` nullable, `yjs_state bytea` (BlockSuite snapshot — same format as `doc_yjs_snapshots`), `plain_text text`, `created_by`, timestamps. Creating a doc from a template **copies** the snapshot into a new doc's `doc_yjs_snapshots` row.
- `docs` add `team_id uuid`, `project_id uuid` (scoping for R2 documents view), `owner_id` ( = `created_by` surface). Index both.

### 3.2 Packages
- `@cline/config`: `RELATION_TYPES`, `ESTIMATE_SCALES`, `ACTIVITY_TYPES`, `parseIssueKey` generalised; `issueKey(team, n)`.
- `@cline/db`: `queries/issues.ts` — `getIssueByKey`, `updateIssue` now **diffs old vs new and writes `issue_activity` in the same transaction** (helper `queries/issue-activity.ts#recordIssueActivity`), sub-issue ops, `setIssueProjects`; new `queries/relations.ts`, `queries/labels.ts` (CRUD, merge, archive, usage count), `queries/templates.ts` (issue + doc), `queries/docs.ts` gains `listDocsByScope`, `createDocFromTemplate`.
- `@cline/helpers`: `estimates.ts` (scale option lists/validation), `relations.ts` (inverse mapping + cycle check helper), `template.ts` (`applyIssueTemplate`, `{{date}}`, `{{user}}` tokens).
- `@cline/ui`: `date-picker` (honours first-day-of-week pref), `property-row`, `combobox`, `tree-list`, `chip`, `priority-icon`, `estimate-badge`.

### 3.3 apps/web
- **Full-page issue** — `app/(app)/issues/[key]/page.tsx` (+ `loading.tsx`, `not-found.tsx`). Components in `components/issues/`: `issue-view.tsx` (shared with Inbox), `issue-header.tsx` (breadcrumb `Team › KEY-n Title`), `issue-description.tsx` (reuse existing description editor/markdown), `sub-issues.tsx` (`+ Add sub-issues`), `resources.tsx`, `issue-activity.tsx` (feed merging `issue_activity` + `issue_comments`, live via Redis pubsub where available), `issue-comment-composer.tsx` (existing `issue-comments.tsx` logic + send-key pref), `issue-properties.tsx` (right sidebar: **Status, Team, Priority, Assignee, Estimate, Due date, Labels, Project + Milestone**, plus Cycle/Sprint/Release placeholders until Phase 4), `project-multi-select.tsx` (multi-project linking; primary star), `relations.tsx` (**Related / Blocked by / Blocks** pickers with issue search), `estimate-picker.tsx`.
- **Replace the drawer:** `components/kanban/board.tsx` card click / `Enter` → `router.push('/issues/KEY')`; `Cmd+K` results link to the page; delete the drawer-opening path (keep `Sheet` primitive in `@cline/ui`). `Esc` on the page → back. Keyboard: `c` new issue dialog with template picker, `s`, `1–4` unchanged on the board.
- **Labels (global)** — `settings/issues/labels/page.tsx`: table with colour swatch, description, usage count; create/edit/delete/merge/archive; label picker everywhere uses the same global list.
- **Templates** — `settings/issues/templates/page.tsx` (list/create/edit issue templates with live preview; default fields), `settings/features/documents/page.tsx` (document templates: create from existing doc "Save as template" or blank BlockSuite editor; plus Documents feature settings), template picker in new-issue dialog and "New doc" menu.
- **Documents view (R2)** — `teams/[key]/docs/page.tsx`, `projects/[id]/docs/page.tsx` with tabs `Overview | Documents | Automations | Members`; group rows (project/folder) with doc count + `+`; table **Name · Created · Last edited · Owner**. Existing `/docs` tree stays the global Confluence-style space.
- Server actions: `lib/actions/{issues,labels,templates,relations}.ts`.

### 3.4 services/mcp
Add tools: `get_issue_activity`, `add_issue_comment`, `link_issues(issueId, relatedId, type)`, `list_labels`, `set_issue_estimate`, `list_issue_templates`, `create_issue_from_template`; `get_issue` returns relations, projects, sub-issues. `services/sync` unchanged.

- **Per-issue time tracking (Item 65):** Support manual time entry (duration, date, optional note) and an optional start/stop timer on each issue (`issue_time_entries` table + server actions + MCP tools), rolling up per issue, per user, and per project (surfaced in Phase 8 Usage Metrics Dashboard).

### 3.5 Verification (Phase 3)
- [ ] `/issues/CLN-<n>` loads for old issues; new issues get `TEAMKEY-n`; both resolve. Drawer gone; board card click navigates; Back/Esc returns.
- [ ] Editing any property writes a correct activity row; feed shows chronological entries + comments; comment composer follows send-key pref.
- [ ] Estimate scale per team works. Issue linked to ≥2 projects shows both; primary mirrors `issues.project_id`; board filters still work.
- [ ] `related` / `blocks` / `blocked_by` display on both ends; self-link and `blocks` cycles rejected.
- [ ] Sub-issues add/remove, progress count.
- [ ] Global labels CRUD + merge; used across teams/boards.
- [ ] Issue template creates issue with prefilled title/body/labels/defaults; doc template creates a doc with copied content.
- [ ] Team + project Documents views render tabs, grouped counts and columns per R2.
- [ ] MCP tools respond. Baseline checks.
- **Commit:** `feat(phase-3): full-page issues, estimates, relations, activity, global labels, templates, docs views`

---

## §B.8 PHASE 4 — Projects, Initiatives, Views, Workflows, Releases, Sprints & Cycles

### 4.1 DB — `sql/0012_projects_initiatives_views.ts`, `sql/0013_workflows_cycles.ts`; `schema/{projects,initiatives,views,workflows,releases,sprints,cycles}.ts` (move `projects`/`issueViews` out of `workspace.ts` **by re-export only**; do not rename tables)
**Projects (global, assignable to teams; Linear parity)**
- `projects` add: `icon`, `color`, `start_date`, `description_doc_id` (BlockSuite doc), `status_id uuid`, `health` normalised to (`on_track|at_risk|off_track|none`), `priority` normalised (`none|urgent|high|medium|low`), `completed_at`, `canceled_at`; keep legacy `status` text mirrored from status category.
- **`project_statuses`** (Settings → Projects → Statuses): `id`, `name`, `category` (`backlog|planned|started|completed|canceled`), `color`, `position`. **Seed 5 defaults: Backlog, Planned, In Progress, Completed, Cancelled** (cancel/complete are terminal categories). Rename/recolour/add custom within categories; cannot delete a status in use.
- **`project_teams`** (project_id, team_id) — many-to-many; backfill from `projects.team_id` (keep column as legacy primary team).
- **`project_milestones`** (`id, project_id, name, description, target_date, position, completed_at`); `issue_projects.milestone_id` FK now added.
- **`project_updates`** (`id, project_id, author_id, health, body_md, created_at`) — creating an update sets `projects.health`.
- `project_label_links` (project_id,label_id; labels `scope='project'`), `project_templates` (`name, defaults jsonb (status, priority, team_ids, milestones[], label_ids), body_md`).
- **`project_daily_stats`** (`project_id, day, scope_count, started_count, completed_count`, PK(project_id,day)) — drives the sparkline/% ring.
**Initiatives**
- **`initiatives`** (`id, name, description, status` (`proposed|planned|active|completed|canceled`), `health` (`on_track|at_risk|off_track|none`), `owner_id, target_date, icon, color, created_at`), **`initiative_projects`** (initiative_id, project_id), **`initiative_links`** (parent_id, child_id — sub-initiatives, depth ≤ 5, multiple parents allowed, cycle check), **`initiative_updates`** (health + body_md).
**Saved views (A1)**
- `issue_views` add: `description`, `scope` (`personal|team|workspace`), `owner_id`, `filters jsonb`, `layout` (`board|list`), `group_by`, `sort jsonb`, `display jsonb`, `shared bool`, `updated_at`. Existing columns (`state, assigneeId, projectId, boardId, teamId`) are migrated into `filters` and kept for back-compat. Filter grammar (in `@cline/helpers/view-filters.ts`): `{ all|any: [{field, op, value}] }` over state, category, assignee (`me` token), team, project, label, priority, estimate, createdWithin (`"7d"`), updatedWithin, dueBefore, cycle, sprint, release, hasAssignee. **"Sales team view auto-surfacing new issues"** = `team = SALES AND createdWithin 7d AND state in (Backlog, Todo)` evaluated live at query time; **global overview** = seeded workspace view "All issues".
**Per-project workflow pipelines (A2, Jira-style)**
- **`workflows`** (`id, name, scope` (`workspace|team|project|board`), `team_id`, `is_default bool`), **`workflow_states`** (`id, workflow_id, name, category` (`backlog|unstarted|started|completed|canceled`), `color, position, is_initial bool, is_release bool`), **`workflow_transitions`** (`workflow_id, from_state_id, to_state_id, name, requires_release_date bool`), PK(workflow_id, from, to).
- `projects.workflow_id`, `boards.workflow_id` (project **or** board assignment; board wins when set), `issues.workflow_state_id uuid`, `issues.release_date date NULL` (optional).
- **Default workflow** seeded = Backlog→Todo→In Progress→Done with all-to-all transitions; example template "Release flow": `To-Do → In Progress → Ready to Release → Released` (Released has `is_release=true`, completed category, transition into it prompts the **optional release date**). Existing issues backfilled to the default workflow state matching `issues.state`.
- **Compatibility rule:** `issues.state` (enum `workflow_state`) is **kept and auto-derived** from `workflow_states.category` (`backlog→Backlog`, `unstarted→Todo`, `started→In Progress`, `completed|canceled→Done`) so Kanban, MCP, GitHub webhook transitions and Better Stack flows keep working. Transitions are enforced in `queries/issues.ts#transitionIssue(issueId, toStateId)`; webhook-driven transitions go through the same function (map to the first state in the category when the exact transition is not allowed → log and skip).
**Releases (Jira-style tag release)** — **`releases`** (`id, name, version, tag_name, repo_id` (FK arrives Phase 5; nullable uuid now)`, target_sha, release_date, status` (`unreleased|released|archived`), `notes_md, created_by`), **`release_issues`** (release_id, issue_id), `issues.release_id` convenience. Marking `released` moves linked issues whose workflow has an `is_release` state into it (with optional release date). GitHub tag/release creation is wired in Phase 5 (§5.4).
~~**Sprints (Jira-style, manual)**~~ — **Removed in 0018; Cycles are the sole timebox.** Historical spec: **`sprints`** (`id, team_id, board_id, name, goal, starts_at, ends_at, status` (`planned|active|completed`), `completed_at, created_by`), `issues.sprint_id`. One active sprint per team/board; completing prompts **move unfinished to backlog or next sprint**; sprint backlog = issues with `sprint_id IS NULL` on that team.
**Cycles (Linear-style; the only timebox primitive)** — `cycles` add `team_id uuid`, `number int`, `auto_generated bool`, `status`, `completed_at`; **`team_cycle_settings`** (`team_id PK, enabled, duration_weeks 1..8, start_day smallint, cooldown_weeks smallint DEFAULT 0, upcoming_count smallint DEFAULT 2, auto_add_started bool, rollover_unfinished bool DEFAULT true`); **`cycle_daily_stats`** (`cycle_id, day, scope, started, completed`). Sub-teams with `inherit.cycles=true` use the parent's cycle rows. Cooldown dates cannot receive issues. **Cycles and Sprints coexist**: sprints are manual & release-linked; cycles are automatic, release-independent, and a team may use either/both (UI shows only enabled ones).

### 4.2 Packages
- `@cline/config`: `PROJECT_STATUS_CATEGORIES`, `HEALTH_VALUES`, `INITIATIVE_STATUSES`, `WORKFLOW_CATEGORIES`, `CATEGORY_TO_LEGACY_STATE`, `MAX_INITIATIVE_DEPTH=5`, `CYCLE_MAX_WEEKS=8`.
- `@cline/db` new query modules: `projects.ts` (extract + extend from `workspace.ts`; list with rollups: health, lead, issue counts, % complete, active milestone, sparkline series), `project-updates.ts`, `initiatives.ts` (rollup = recursive over sub-initiatives → projects → issues), `views.ts` (filter → SQL compiler, `runView`), `workflows.ts`, `releases.ts`, `sprints.ts`, `cycles.ts` (`ensureUpcomingCycles`, `rolloverCycle`, `autoAddStarted`, `cycleBurnup`), `stats.ts` (`bumpProjectStats`, `bumpCycleStats`).
- `@cline/helpers`: `view-filters.ts`, `workflow.ts` (`canTransition`, `categoryToLegacyState`), `cycles.ts` (date math w/ time zone from workspace settings + first-day pref), `rollup.ts`, `sparkline.ts`.
- **Jobs** (`packages/db/src/jobs/{cycles,stats}.ts`) executed (a) lazily on relevant page loads guarded by a Postgres advisory lock and (b) by `apps/web/src/app/api/internal/cron/[job]/route.ts` secured with new env `CRON_SECRET` (hit from host crontab/`curl`; no new Compose service).
- `@cline/ui`: `progress-ring`, `sparkline`, `burnup-chart` (own SVG, **no chart dep**), `health-badge`, `priority-bars`, `data-table` (sortable/filterable), `filter-bar`, `kanban` accepts dynamic columns.

### 4.3 apps/web
- **Projects table (R3)** `app/(app)/projects/page.tsx` (+ `teams/[key]/projects`): columns Name (icon + title + active milestone chip) · Health · Priority bars · Lead · Target date · Issues · Status (% ring + sparkline); "New project" dialog (name, teams multi-select, lead, dates, template). `projects/[id]/page.tsx` tabs: Overview (updates composer with health, milestones, progress), Issues, Documents (R2), Updates.
- **Settings:** `settings/projects/{statuses,labels,templates,updates}/page.tsx`, `settings/features/{initiatives,releases}/page.tsx` (initiative/release feature settings + defaults), `settings/administration/workflows/page.tsx` (visual pipeline editor: states list w/ category + colour, transition matrix, "Assign to project/board", preview) — add to R5 Administration group.
- **Initiatives** `app/(app)/initiatives/page.tsx` (table: name, status, health, owner, target, projects, rolled-up progress) + `initiatives/[id]/page.tsx` (projects list, sub-initiatives tree, updates feed, health picker).
- **Views** `app/(app)/views/page.tsx` (list: personal/team/workspace) + `views/[id]/page.tsx` (board/list rendering `runView`) + filter-bar editor "Save as view"; seeded "All issues" workspace view.
- **Workflow-driven board:** `components/kanban/board.tsx` builds columns from the board/project's workflow (falls back to default 4); drag enforces `workflow_transitions` (invalid drop = toast); moving into an `is_release` state opens the optional **release date** popover.
- **Releases** `app/(app)/releases/page.tsx` + `releases/[id]/page.tsx` (create release: name/version/tag/repo/date, add issues, "Mark released").
- ~~**Sprints** `teams/[key]/sprints/page.tsx`~~ (removed — use Cycles); **Cycles** `app/(app)/cycles/page.tsx` + `teams/[key]/cycles/page.tsx` + `cycles/[id]/page.tsx` (progress/burn-up) + `settings/administration/teams/[key]` Cycles tab (settings).
- Issue properties sidebar now fully shows Project+Milestone, Cycle, Release, workflow state picker.
- Audit events for all new mutations.

### 4.4 services/mcp
`list_projects` (with status/health), `create_project`, `post_project_update`, `list_views`, `run_view`, `list_cycles`, `list_initiatives`, `transition_issue`.

- **Custom Deployment Workflow & Scripted Stage Actions (Item 62):** When an issue enters a configured workflow stage (e.g., `Ready to Release`), surface a contextual **Deploy** button. Clicking **Deploy** runs a user-defined **sandboxed JavaScript** or **shell script** (e.g., running `gh` to create a GitHub Deployment request approved on GitHub). The runner and payload (issue/sprint/project/tag metadata) must be **generic and target-agnostic** for any deployment target, with a **Script Management UI** in Workspace Settings to create, edit, test, delete, and bind scripts to workflow stages or sprint completions.
- **Public Roadmap (Item 64):** Extend Foundation Phase C public publish (`/p/[slug]`) with a **read-only publicly publishable roadmap page** accessible without login, granular **opt-in visibility** per project, initiative, and issue (no public comments/interactions), and a shareable link / custom public URL.

### 4.5 Verification (Phase 4)
- [ ] Projects table matches R3 columns; creating a project assigned to 2 teams shows under both; status workflow Backlog→Planned→In Progress→Completed/Cancelled changes via UI and syncs legacy `status`.
- [ ] Project update sets health shown in table; milestone chip appears; sparkline/ring update when issues complete.
- [ ] Initiative rolls up progress from nested sub-initiatives; statuses + health updates work; depth 6 refused.
- [ ] Saved views: "Sales new issues" view (team + createdWithin 7d) auto-surfaces a newly created issue; "All issues" overview exists; personal/team/workspace scoping honoured.
- [ ] Custom workflow `To-Do → In Progress → Ready to Release → Released` assigned to a project: board columns follow it, illegal transition blocked, release date prompt appears, `issues.state` derives correctly; GitHub webhook/MCP transitions still work.
- [ ] Release created, issues linked, marked released. ~~Sprint planned/started/completed with carry-over choice.~~ (Sprints removed.)
- [ ] Cycles: enabled for a team, upcoming cycles auto-generated (1–8 wks, cooldown honoured), unfinished issues roll over, started issues auto-added, burn-up renders.
- [ ] Baseline checks.
- **Commit:** `feat(phase-4): projects, initiatives, saved views, workflows, releases, sprints, cycles`

---

## §B.9 PHASE 5 — Inbox, Notifications, Announcements & GitHub/Repo Sync

### 5.1 DB — `sql/0014_inbox_sync.ts`; `schema/{inbox,announcements,integrations,repos}.ts`
- **`notifications`**: `id, user_id, type` (`mention|assignment|status_change|comment|project_update|announcement|due_date|pr_review|branch_linked|pr_linked|team_update|webhook_event`), `issue_id, project_id, actor_id, event_id, payload jsonb, is_priority bool` (drives **Priority / Other** tabs), `read_at, done_at, snoozed_until, created_at`; idx (user_id, done_at, created_at DESC).
- **`inbox_events`** (captured webhook events): `id, source` (`github|betterstack|system`), `event_type, repo_id, payload jsonb, issue_id, created_at`. Existing signed handlers also persist here.
- **`announcements`**: `id, scope` (`workspace|team|project`), `team_id, project_id, title, body_md, author_id, pinned, created_at`; **`announcement_reads`**(user_id, announcement_id).
- **`integration_connections`** (shared with Phase 6): `id, provider` (`github|slack|discord|google_calendar`), `scope` (`workspace|user`), `user_id, external_account_id, external_login, access_enc text, refresh_enc text, meta jsonb, status, created_at`. Tokens encrypted with `encryptSecret` (helper in `packages/helpers/src/crypto.ts`; **add here if absent**, AES-256-GCM keyed from `AUTH_SECRET`).
- **`repos`**: `id, provider='github', full_name unique, default_branch, installation/connection_id, team_id, board_id, project_id, sync_enabled bool, sync_direction` (`inbound|bidirectional`), `webhook_secret_enc, last_synced_at`.
- **`external_links`**: `id, issue_id, repo_id, kind` (`branch|pr|issue`), `external_id` (branch name / PR number / issue number), `url, title, state` (`open|merged|closed|draft`), `author_login, last_synced_at, comment_id` (GitHub comment we posted), UNIQUE(repo_id, kind, external_id, issue_id).
- **`project_webhooks`**: `id, project_id` (NULL = workspace default), `kind='discord'`, `url_enc`, `events text[]` (`project.status_changed`, `project.update_created`), `enabled`.
- `notification_deliveries` (outbox: `notification_id, channel, status, error, attempted_at`), `users.github_login text`, `releases.repo_id` / `release.tag_pushed_at` FKs (wire Phase 4 placeholder).

### 5.2 Packages
- `@cline/integrations`: `github.ts` extend — `listRepos`, `createWebhook`, `getIssue/listIssues`, `updateIssue`, `commentOnPr/Issue` (idempotent via hidden marker `<!-- cline-link:KEY -->`), `createTag`/`createRelease`; `discord.ts` add `sendProjectEvent(webhookUrl, event)` (embeds: project, old→new status, health, update body, link); `slack.ts` (optional incoming-webhook delivery); `fanout.ts` consults `approved_events` (Phase 1). New `notify.ts` dispatcher.
- `@cline/helpers`: `branch-link.ts` (`extractIssueKeys(branchName | title | body, teamKeys)` — regex `\b([A-Z][A-Z0-9]{1,5})-(\d+)\b`, also `cln-12-slug`), `notify.ts` (preference resolution: per-event channel toggles, **quiet hours** with tz, **digest** bucketing), `github-map.ts` (GitHub issue/PR ↔ Cline issue field mapping).
- `@cline/db`: `queries/notifications.ts` (`createNotification` fan-out, `listInbox(tab)`, `markRead/Done/Snooze`, `unreadCount`), `queries/inbox-events.ts`, `queries/announcements.ts`, `queries/repos.ts`, `queries/external-links.ts`, `queries/project-webhooks.ts`.
- `@cline/cache`: pub/sub channel `inbox:<userId>` for live badge updates (no-op if Redis down).
- Jobs: `jobs/digest.ts`, `jobs/repo-sync.ts` (periodic reconcile), cron routes `/api/internal/cron/{digest,repo-sync}`.

### 5.3 apps/web
- **Inbox (R4)** `app/(app)/inbox/page.tsx` (+ `[key]` selected param): split layout; tabs Priority/Other; list rows (icon, actor, title, time, unread dot); right pane `<IssueView embedded>`; actions: done, snooze, mark unread; sidebar badge from `unreadCount` (SSR + pubsub/polling fallback). **Pulse** `/pulse`: reverse-chron workspace activity (issue_activity + project updates + releases), filterable by team. **Reviews** `/reviews`: open `external_links` PRs where `author_login`/reviewer matches `users.github_login` (**linking only; no review UI**). **Automations** `/automations`: cards + toggles for Branch auto-link, Repo↔board sync, Discord project hooks. **Announcements** `app/(app)/announcements/page.tsx` — workspace / team / project scoped channel; composer (Markdown), pin, unread tracking; team & project pages show their own announcements tab.
- **Settings:** `settings/integrations/page.tsx` (All integrations: GitHub, Discord, Slack, Google Calendar status cards), `settings/integrations/github/page.tsx` (connect token/app, list & enable repos, map repo → team/board/project, sync direction, webhook status), `settings/projects/updates/page.tsx` (**Discord webhook** URL, event toggles, test button), notification delivery for `settings/account/notifications`.
- **Webhooks:** extend `api/webhooks/github/route.ts` (keep HMAC verification): handle `create/push` (branch), `pull_request`, `pull_request_review`, `issues`, `issue_comment`; store `inbox_events`; run branch/PR matchers. Better Stack handler also stores `inbox_events`. Both create notifications for the target team.

### 5.4 Behaviours
1. **Branch-to-ticket auto-linking:** a connected repo branch/PR whose name/title/body matches a ticket key → upsert `external_links(kind=branch|pr)`, write `issue_activity(branch_linked|pr_linked)`, post an **Inbox message** to assignee + team members ("Branch `feat/CLN-12-x` linked to CLN-12 · board Y"), idempotent per (repo, branch, issue).
2. **Repository-to-board sync:** repo mapped to a board/project; inbound: GitHub issues → Cline issues (`externalKey = gh:owner/repo#n`, `source='github'`), create/update/close; bidirectional: Cline state/title changes on those issues pushed back; loop-prevention via `source` + `last_synced_at` + etag; conflict = latest `updated_at` wins; periodic reconcile job + webhook-driven.
3. **Bidirectional MR/PR ↔ task linking (linking only):** on link, (a) Cline task gets activity + resource entry with PR title/state/url; (b) GitHub PR/issue gets **one** comment "Linked to Cline task KEY — url" (updated, not duplicated, via marker). PR state changes (opened/merged/closed) update the link and may transition the issue **only** via existing GitHub transition rules / workflow transitions. **No review/diff/approve features (deferred).**
4. **Notifications:** `createNotification` → dispatcher applies each recipient's per-event toggles, quiet hours (queue until window end), digest (batch daily/weekly), channels in-app/email (SMTP)/Slack (optional). **Team notifications:** updates to tasks on a team's board notify that team's members (respecting team visibility + prefs). Mentions in comments/docs create `mention` priority notifications.
5. **Member announcement channel:** posting an announcement creates `announcement` notifications for the scope audience (workspace/team/project).
6. **Project Discord webhooks:** on project status change (`project_statuses` category/name) or new `project_updates` row → `sendProjectEvent` to project-specific hook else workspace default; honours `approved_events`; failures logged to `notification_deliveries`/audit, never block the mutation.
7. **Release tags:** "Create tag on GitHub" from a Release (Phase 4) calls `createTag/createRelease` against the mapped repo and stores `tag_pushed_at`.

### 5.5 services
`services/mcp`: `list_inbox`, `mark_notification_done`, `create_announcement`, `list_linked_prs(issue)`. `services/sync`: publish `inbox:<userId>` events untouched (Redis optional).

### 5.6 Verification (Phase 5)
- [ ] Signed GitHub webhook with branch `cln-12-foo`/`SALES-3-bar` creates link + inbox message + issue activity; replaying the same delivery adds nothing.
- [ ] Repo mapped to board: a GitHub issue appears as a Cline issue; changing it in Cline updates GitHub; no ping-pong loop.
- [ ] PR mentioning a key links both ways with exactly one GitHub comment, edited on state change.
- [ ] Inbox split view works (tabs, mark done, snooze, badge count updates live and degrades to polling when Redis down); embedded issue view = same component as `/issues/[key]`.
- [ ] Notification prefs/quiet hours/digest respected (unit-test `notify.ts`). Announcements deliver to the right audience. Team update notifications reach team members only.
- [ ] Changing project status or posting a project update fires the Discord webhook (test button + real event).
- [ ] Baseline checks.
- **Commit:** `feat(phase-5): inbox, notifications, announcements, github repo sync & mr linking, discord project hooks`

---

## §B.10 PHASE 6 — Security, Connected Accounts (MCP Connectors), Media Manager

### 6.1 DB — `sql/0015_security_connectors.ts`; `schema/{security,connectors}.ts`
- **`passkeys`** (`id, user_id, credential_id text UNIQUE, public_key bytea, counter bigint, transports text[], device_name, backed_up bool, created_at, last_used_at`); `auth_challenges` (`id, user_id nullable, challenge, purpose, expires_at`) — Redis first, DB fallback.
- **`personal_api_keys`** (`id, user_id, name, prefix text, key_hash text UNIQUE, scopes text[], last_used_at, last_used_ip, expires_at, revoked_at, created_at`). Format `cln_pat_<prefix>_<secret>`; shown once; hash via `crypto.ts`.
- `sessions` add `user_agent, ip, device_label, last_active_at, revoked_at`; session creation (`lib/auth.ts`) populates them; `lastActive` throttled (≤1 write/min).
- **`mcp_connectors`**: `id, scope` (`workspace|user`), `owner_id, name, slug, url, transport` (`streamable_http|sse`), `auth_type` (`none|bearer|header`), `secret_enc, headers_enc, enabled, status, tools_cache jsonb, tools_checked_at, created_by`.
- `media_objects`: add (idempotently) `size_bytes, mime, uploaded_by, deleted_at`; extend `media_owner_type` with `project`, `comment`, `template`, `emoji`. **`media_links`** (media_id, entity_type, entity_id) for multi-reference tracking (populated from `queries/media.ts` when issues/docs/templates/comments embed a key; backfill by scanning `doc_yjs_snapshots` plain text / issue markdown for stored keys).

### 6.2 Packages
- `@cline/helpers/crypto.ts`: `encryptSecret/decryptSecret`, `hashToken`, `generateApiKey`, constant-time compare.
- `@cline/integrations`: `webauthn.ts` (wrap `@simplewebauthn/server`), `mcp-client.ts` (`@modelcontextprotocol/sdk` Client over StreamableHTTP/SSE: `connect`, `listTools`, `callTool`, timeouts, **SSRF guard**: https only in production, block private/link-local IP ranges unless `ALLOW_PRIVATE_MCP_HOSTS=1`), `calendar.ts` (Google Calendar read-only OAuth: list upcoming events, link to issues due dates), github personal connect helper (`users.github_login`).
- `@cline/db`: `queries/security.ts` (passkeys, sessions list/revoke, api keys), `queries/connectors.ts`, `queries/media.ts` extended (`listMedia(filters)`, `getMediaUsage`, `deleteMedia` soft-delete + R2 delete + audit).
- **Approved deps (A4):** `@simplewebauthn/server`, `@simplewebauthn/browser`.

### 6.3 apps/web
- **Account → Security & access** `settings/account/security/page.tsx`: **Passkeys** (list/add/rename/remove; WebAuthn registration), **Personal API keys** (create dialog: name, scopes, expiry → copy-once; list with prefix, scopes, last used; revoke), **Devices / active sessions** (list with device, IP, last active, "this device"; revoke one / revoke all others), placeholder slot for **Authorized applications** (Phase 7, `[GOOD-TO-HAVE]`).
- API: `api/auth/passkeys/{register/options,register/verify,login/options,login/verify}/route.ts`; login page adds "Sign in with passkey" (passkey login **only** for existing `active` users — still invite-gated); `lib/api-auth.ts` (`authenticateRequest`: session cookie | `Bearer cln_pat_…` | OAuth token in P7) reused by `/api/v1`, MCP.
- **Account → Connected accounts** `settings/account/connections/page.tsx`: cards — **MCP connectors** (**`[MUST-HAVE]`**: user-scoped; add by URL + auth, "Test connection" lists tools, enable/disable, remove), **GitHub** (link personal account → `github_login`), **Calendar** (Google connect), Slack (notification webhook). Admin → `settings/administration/mcp/page.tsx`: workspace-wide connectors (shared tools, allow-list, who can use), audit of calls.
- **Using connectors inside Cline** (must-have): `api/mcp-connectors/[id]/{tools,call}/route.ts`; `components/connectors/tool-runner.tsx` (issue page "Actions" menu & `Cmd+K` → "Run MCP tool…" with schema-driven form, result written back as comment/resource when chosen); connectors are the action layer for Agents (Phase 7). `services/mcp` exposes `connectors_list_tools` / `connectors_call_tool` proxies.
- **Administration → Security** `settings/administration/security/page.tsx`: session lifetime (`SESSION_TTL_SECONDS` override in `workspace_settings.session_ttl_seconds`), "Revoke all sessions", list of passkey adoption, API-key policy (allow member keys y/n).
- **Media manager** `app/(app)/media/page.tsx` + `settings/administration/media` link: grid/table of all R2 files (thumbnail, name, size, type, uploader, date), filters (type, owner kind, uploader, orphaned), **linked-to** column (chips to issue/doc/project/template), detail drawer, delete with usage warning (deletes R2 object + soft-deletes row; references render "file removed"), bulk delete orphaned.
- Audit: `passkey.added|removed`, `api_key.created|revoked`, `session.revoked`, `mcp_connector.added|removed|called`, `media.deleted`.

### 6.4 services/mcp
`services/mcp` auth accepts personal API keys (hash lookup) in addition to `MCP_API_KEY`/IP allow-list; tools respect key scopes.

### 6.5 Verification (Phase 6)
- [ ] Register a passkey, sign out, sign in with it; suspended user cannot; removing last passkey leaves OIDC intact.
- [ ] Create PAT → call an authenticated endpoint with `Authorization: Bearer`; revoke → 401; secret never re-displayed; hash only in DB.
- [ ] Sessions list shows device/IP/last active; revoking another session logs that device out.
- [ ] Add an MCP connector (e.g., a local test server), test lists tools, call one from the issue page; private-IP/SSRF target refused in production mode; secrets encrypted at rest.
- [ ] GitHub + Calendar connections store encrypted tokens; link GitHub login drives Reviews page.
- [ ] Media manager lists files with correct linked entities; deleting a linked file warns and removes object from R2.
- [ ] Baseline checks.
- **Commit:** `feat(phase-6): passkeys, api keys, device sessions, mcp connectors, connected accounts, media manager`

---

## §B.11 PHASE 7 — Public REST API, OAuth Apps, Authorized Apps & Agents v1

### 7.1 DB — `sql/0016_api_oauth_agents.ts`; `schema/{oauth,agents}.ts`
- **`oauth_apps`**: `id, name, description, logo_media_id, developer, developer_url, client_id text UNIQUE, client_secret_hash, redirect_uris text[], scopes text[], webhook_url, webhook_secret_enc, is_agent bool, agent_mcp_connector_id uuid NULL, enabled bool, created_by, created_at`.
- **`oauth_authorizations`**: `id, app_id, user_id, scopes text[], actor` (`user|app`), `created_at, revoked_at`, UNIQUE(app_id,user_id). **`oauth_codes`** (PKCE S256; Redis first, DB fallback; 60 s TTL). **`oauth_tokens`**: `id, authorization_id, access_hash, refresh_hash, scopes, expires_at, revoked_at, last_used_at`.
- `webhook_deliveries` (`id, app_id, event, payload jsonb, status, attempts, response_code, next_attempt_at, created_at`).
- Agents: `issues.delegate_app_id uuid REFERENCES oauth_apps(id) ON DELETE SET NULL` (+ `delegated_by`, `delegated_at`); `issue_comments` add `author_app_id uuid`, `kind` (`comment|thought|question|response`, default `comment`); `issue_activity.actor_app_id` (already present). **`assignee_id` is unchanged and remains the accountable human.**
- Scopes (constants): `read`, `write`, `issues:create`, `comments:create`, `admin`, **`app:assignable`**, **`app:mentionable`**.

### 7.2 Packages
- `@cline/config`: `OAUTH_SCOPES`, `AGENT_COMMENT_KINDS`, `API_VERSION="v1"`, rate-limit defaults.
- `@cline/db`: `queries/oauth.ts` (apps CRUD, authorize, token issue/refresh/revoke, `listAuthorizationsForUser`, `revokeAuthorization`), `queries/webhook-deliveries.ts`, `queries/agents.ts` (`delegateIssue`, `undelegateIssue`, `listDelegatedIssues(appId|userId)`).
- `@cline/helpers`: `rate-limit.ts` (Redis fixed-window, in-memory fallback), `pagination.ts` (cursor), `webhook-sign.ts` (HMAC-SHA256 `Cline-Signature` + timestamp), `scopes.ts`.
- `@cline/integrations`: `webhooks.ts` (signed outbound delivery w/ retry/backoff via DB outbox, driven by cron route `/api/internal/cron/webhooks` + inline first attempt).

### 7.3 apps/web
- **Public REST API** `apps/web/src/app/api/v1/…/route.ts` (+ `[id]/route.ts`): `issues` (list/filter/create/update/delete=trash), `issues/[id]/comments`, `issues/[id]/relations`, `issues/[id]/activity`, `projects`, `project-updates`, `teams`, `team-members`, `documents` (metadata + plain text/markdown export; no Yjs binary), `labels`, `users`(me, list), `cycles`, `initiatives`, `views`, `releases`, `webhooks`. Auth via `lib/api-auth.ts` (session | PAT | OAuth token) with scope checks; cursor pagination, `zod` validation, `429` rate limiting, consistent error JSON, `GET /api/v1/openapi.json` (maintained in `packages/config/src/openapi.ts`). **GraphQL not required.** Every call increments usage counters (Phase 8).
- **OAuth platform:** `app/oauth/authorize/page.tsx` (consent UI listing scopes, app info), `api/oauth/{token,revoke,introspect}/route.ts`, PKCE + client-secret flows, refresh tokens; tokens usable on `/api/v1` and `/mcp`.
- **Settings:** `settings/administration/api/page.tsx` (API overview: base URL, docs link, workspace PAT policy, rate limits, webhooks list), `settings/administration/applications/page.tsx` (register/manage apps: name, logo, redirect URIs, scopes, client id/secret (shown once, rotate), webhook URL/secret, **agent toggle**, per-app kill switch, delivery log).
- **Authorized applications — `[GOOD-TO-HAVE]`:** user page under `settings/account/security` section (or `settings/account/applications/page.tsx`) listing every external OAuth app the user authorized with granted scopes (human-readable), authorized date, last used; **Review scopes** dialog; **Revoke** per app (invalidates tokens, audit `oauth.authorization_revoked`). Build last in the phase; may slip without blocking acceptance.
- **Agents v1 (lean)** — human-in-the-loop by construction:
  1. **Delegate field**: `issue-properties.tsx` shows `Delegate` (only apps with `is_agent && enabled` and the issuer's `app:assignable`); only a human with write access can set/clear it; assignee stays human; agents cannot self-delegate or change assignee.
  2. **Mentions**: `@AppName` in a comment/description (apps with `app:mentionable`) triggers the same event.
  3. **Outbound webhook** on `issue.delegated` / `issue.mentioned` (signed; payload = issue snapshot, recent comments, actor, comment) — **only when explicitly delegated/mentioned**; never auto-run on creation/state change.
  4. **MCP-powered actions**: if `agent_mcp_connector_id` is set, Cline calls that connector's configured tool with the event (Phase 6 `mcp-client`); results/steps are posted back; otherwise the external agent responds via REST.
  5. **Agent output → issue thread**: `POST /api/v1/issues/:id/comments` with `kind: thought | question | response` (+`author_app_id`) rendered in the feed with an agent badge; questions notify the human assignee/delegator.
  6. **Safety**: agent tokens limited to `read`, `comments:create`, and non-terminal state changes; completing/cancelling or reassigning requires a human; every agent action audited (`actor_type=app`); per-app kill switch; rate limits.
  7. **micro1 compliance:** Cline agents must never be used to author micro1 `instruction.md`/`reasoning.md`; delegation is opt-in per issue, nothing runs implicitly.
  8. **UI**: `app/(app)/agent/page.tsx` (sidebar **Agent**): issues delegated to agents, awaiting-human questions, recent agent replies; agent badge on cards.
  - **Deferred to Agents v2 (do not build):** streaming Agent Session UI, session states/staleness machine, elicitation UI, workspace/team prompt-guidance editors.
- Audit: `oauth_app.created|updated|disabled`, `oauth.authorized|revoked`, `issue.delegated|undelegated`, `agent.comment`.

### 7.4 services/mcp
OAuth-token auth; tools `delegate_issue`, `list_delegated_issues`, `post_agent_comment`; HTTP `/mcp` accepts PAT/OAuth bearer.

### 7.5 Verification (Phase 7)
- [ ] `curl` with PAT: create/list/update issue, comment, label, project via `/api/v1`; pagination, 401/403/429 behave; OpenAPI served.
- [ ] Register OAuth app → full authorization-code+PKCE flow → token works on `/api/v1`; scope limits enforced; refresh and revoke work.
- [ ] Delegate an issue to an agent app: human assignee unchanged; signed webhook arrives (verify signature); agent posts `thought`/`question`/`response` comments that render with agent badge; agent cannot mark Done/reassign; kill switch stops deliveries.
- [ ] No webhook fires without explicit delegation/mention.
- [ ] (Good-to-have) Authorized apps page lists scopes and revokes access, immediately invalidating tokens.
- [ ] Baseline checks.
- **Commit:** `feat(phase-7): public rest api v1, oauth apps platform, authorized apps, agents v1`

---

## §B.12 PHASE 8 — Usage Metrics, JSON Export, Jira/Linear Importers & Hardening

### 8.1 DB — `sql/0017_usage_export_import.ts`; `schema/{usage,exports,imports}.ts`
- **`usage_daily`**: `day date, user_id uuid NULL` (NULL = workspace total), `metric text` (`storage_bytes`, `media_files`, `api_calls`, `issues_created`, `issues_updated`, `comments_created`, `documents_created`, `doc_edits`, `projects_created`, `mcp_calls`, `webhook_events`, `logins`), `value bigint`, PK(day,user_id,metric). `usage_limits` (`metric, soft_limit, hard_limit NULL`).
- **`export_jobs`**: `id, requested_by, status, object_key, size_bytes, tables jsonb, started_at, finished_at, error`.
- **`import_jobs`**: `id, source` (`jira|linear`), `status, mode` (`dry_run|import`), `options jsonb, stats jsonb, error, created_by, started_at, finished_at`; **`import_id_map`** (`source, source_type, source_id, cline_table, cline_id`, UNIQUE(source,source_type,source_id)) — makes re-runs idempotent.
- Back-fill `usage_daily` from existing rows (issues/docs/comments `created_at`, `media_objects.size_bytes`) so history is "from day one".

### 8.2 Packages
- `@cline/db`: `queries/usage.ts` (`bumpUsage(metric, userId, n)` buffered via Redis INCR with DB fallback; `snapshotStorage()`; `getUsageSeries(range, metric, groupBy=user|day)`), `queries/export.ts` (`streamTable(name)` using cursor, bytea→base64), `queries/imports.ts`.
- Call sites to instrument: `/api/v1` middleware (api_calls), `queries/issues.ts`, `docs.ts`, `comments`, `media.ts`, MCP calls, logins.
- `@cline/integrations/src/importers/{index,types,jira,linear}.ts` — common `Importer` interface **for exactly Jira and Linear** (no generic multi-platform framework): `preview()`, `run()`, with mappers; `adf-to-markdown.ts` (Jira ADF), Linear Markdown passthrough.
  - **Linear importer:** Linear GraphQL API with user-supplied read-only API key (or Linear JSON/CSV export upload) → teams, projects (+ milestones/status), issues (state→category map, priority, estimate, labels, parent, relations, cycle optional), labels, comments (author mapped by email, else `imported_author_name` preserved in body footer), attachments as resources.
  - **Jira importer:** Jira Cloud REST v3 (site URL + email + API token) or JSON export → projects→teams/projects, issues (issue types→labels, statuses→workflow category map, priority, story points→estimate, Jira sprints→Cline cycles matched by name), labels, comments (ADF→Markdown), issue links→relations.
- `@cline/helpers`: `export-format.ts` (versioned envelope), `import-mapping.ts`.

### 8.3 apps/web
- **Usage & limits** `settings/administration/usage/page.tsx`: date range picker; summary cards (storage, API calls, issues, documents, comments…); **daily** line/bar charts (own SVG components from Phase 4 `@cline/ui`); **per-user breakdown table** (sortable by metric, drill-down per user per day); limits warnings. Cron `/api/internal/cron/usage` (daily storage snapshot + rollups).
- **Import & export** `settings/administration/import-export/page.tsx`:
  - **Export:** "Export workspace (JSON)" → creates `export_jobs`, streams all tables **from day one including `usage_daily`** into `exports/<ts>.json` in R2 (`{ meta:{version, exportedAt, migrations}, tables:{ <name>: [rows] } }`), download via presigned URL; admin-only; audited. Credential material (`token_hash`, `key_hash`, `*_enc`, `client_secret_hash`, `passkeys.public_key` counters optional) is **excluded by default**; `includeSecrets` flag is admin-only and off.
  - **Import:** wizard — pick **Jira** or **Linear** → credentials/upload → **dry-run preview** (counts, user matches, warnings) → run (progress via polling `import_jobs`) → report; idempotent via `import_id_map`; imported items get `source='jira|linear'`, `externalKey`.
- Danger-zone link from Workspace page now live. API: `api/export/[id]/download/route.ts`, `api/import/[id]/route.ts`.

- **Time-tracking rollups (Item 65):** Surface per-user and per-project logged-time rollups (from Phase 3 `issue_time_entries`) directly inside the Workspace Usage Metrics Dashboard.
- **Analytics, Observability & Release Tracking — future integrations building on Item 62 (Item 63):**
  - **PostHog integration:** Embedded product analytics dashboard inside Cline for product decisions, funnels, and usage tracking.
  - **OpenTelemetry (OTel) API query integration:** In-app observability querying OTel APIs to inspect service activity directly inside Cline.
  - **Release tree / release map:** Visual release tracking surface showing how a release progresses across environments (dev -> staging -> prod) alongside linked issues and scripted deployment events.

### 8.4 Hardening & Parity Audit
- Permission matrix review across all new routes/actions (members vs admins vs suspended vs agents vs PAT scopes); add missing `requireAdmin`.
- Index review on `issue_activity`, `notifications`, `usage_daily`, `external_links`, view-filter columns; `EXPLAIN` the Projects table and Inbox queries.
- Redis-off drill: stop Redis, run every core flow (board, issue page, docs, inbox, API) — nothing hard-fails.
- Update `README.md` (new env vars: `CRON_SECRET`, `ALLOW_PRIVATE_MCP_HOSTS`, GitHub connection, Twemoji hosting), `.env.example`, `docker-compose.yml` (no new services), `infra/nginx/nginx.conf` (no change expected; verify `/api/internal` is not publicly routable without secret).
- **Linear parity checklist** (produce `docs/linear-parity.md`): products/projects/views/automation/teams, each marked ✅/🟡/❌ with notes.
- Remove stubs/"Coming in Phase N" empty states that are now implemented.

### 8.5 Verification (Phase 8)
- [x] Usage dashboard shows daily series and per-user breakdown with plausible back-filled history; API call and storage metrics increment.
- [x] Export JSON downloads, parses, contains every table incl. `usage_daily`, excludes secrets by default; row counts match `SELECT count(*)`.
- [x] Linear import (sandbox workspace/export) and Jira import (sample project/export) produce teams, projects, issues, labels, comments with correct mapping; re-running creates no duplicates; dry-run writes nothing.
- [x] Redis-off drill passes; permissions audit complete; `docs/linear-parity.md` committed; full baseline.
- **Commit:** `feat(phase-8): complete remaining phase 8 items`

---

## §B.12A PHASE 9 — Recurring / Scheduled Initiatives (backlog; do not implement until Phase 8 verification passes)

**Goal:** an optional Recurring / Scheduled toggle on an initiative that automatically creates a new initiative on a configurable cadence, copying structure from the parent/template, with pause/resume, timezone-aware next-run scheduling, idempotent workers, MCP-everything coverage, and Linear-faithful dark-mode controls on the initiative detail/settings panel.

> **Sequencing:** Phase 8 is the active implementation phase. Do **not** start Phase 9 (schema, UI, worker, or MCP) until Phase 8's verification checklist passes. This section is spec-only until then.

### 9.1 DB — `sql/0018_initiative_recurrence.ts`; additive columns on `schema/initiatives.ts` + `schema` exports
- **`initiatives` additive columns** (do not rename existing columns):
  - `recurrence_enabled bool NOT NULL DEFAULT false` — the Recurring / Scheduled toggle on this initiative (the series **source** / parent).
  - `recurrence_cadence text` — `monthly|quarterly|semiannual|annual|custom` (NULL when disabled).
  - `recurrence_interval_months int NULL` — required when cadence is `custom` (every N months, N ≥ 1).
  - `recurrence_title_pattern text NULL` — title template with period tokens (see 9.2). When NULL, default `{name} — {period}`.
  - `recurrence_description_template text NULL` — description copied into each new instance; when NULL, copy `initiatives.description` as-is.
  - `recurrence_timezone text NULL` — IANA tz; default to workspace time zone (Phase 1 `workspace_settings`) when NULL.
  - `recurrence_next_run_at timestamptz NULL` — next scheduled spawn instant in UTC, computed from cadence + timezone.
  - `recurrence_paused bool NOT NULL DEFAULT false` — pause/resume; paused sources keep their config and `next_run_at` but the worker skips them.
  - `recurrence_default_status text NULL` — status for spawned instances (`proposed|planned|active|completed|canceled`); default `proposed` when NULL.
  - `recurrence_parent_id uuid NULL` FK → `initiatives.id` ON DELETE SET NULL — set on **spawned instances** only, pointing back to the source. Spawned instances do **not** inherit `recurrence_enabled` (they are one-shot members of the series).
- CHECK: `recurrence_parent_id` is never equal to `id`; a source may not itself be a spawned instance (`recurrence_enabled` implies `recurrence_parent_id IS NULL`).
- **`initiative_recurrence_runs`** (idempotency log): `id, parent_id` (FK source), `period_key text` (stable id for the cadence window, e.g. `2027-Q1`, `2027-01`, `2027-H1`, `custom:2027-03-01`), `scheduled_for timestamptz`, `spawned_initiative_id uuid NULL`, `status` (`succeeded|failed|skipped`), `error text NULL`, `started_at`, `finished_at`. **UNIQUE(parent_id, period_key)** — a missed or restarted worker cannot insert a second row for the same period, so it cannot duplicate a run.
- Indexes: `(recurrence_enabled, recurrence_paused, recurrence_next_run_at)` for due sources; `recurrence_parent_id` on instances.
- **Structure copy** (from the source at run time) into the new initiative: rendered `name` (title pattern), description (template), `owner_id` (owner/lead), `icon`, `color`, `recurrence_default_status` (or `proposed`), and `initiative_projects` links. Do **not** invent `initiative_members` / `initiative_teams` / label join tables — those associations are not in the Phase 4 initiative schema. If team, member, or label associations are added to initiatives later, the spawn path must copy them too. Do not copy `initiative_updates`, sub-initiative `initiative_links`, or `public_on_roadmap` (leave public off unless the source's recurrence config explicitly opts in). When the source has a `target_date`, shift it forward by one cadence period on the instance.

### 9.2 Packages
- `@cline/config`: cadence enum, title-pattern token list, `MAX_RECURRENCE_CATCHUP` (e.g. 2 missed periods — never fan out an unbounded backfill).
- `@cline/helpers`: `initiative-recurrence.ts` — period-key + `next_run_at` math in the source timezone; title/description rendering.
  - Tokens: `{year}`, `{yy}`, `{quarter}`, `{month}` (zero-padded), `{month_name}`, `{month_short}`, `{period}` (cadence-aware label: `Q1 2027`, `January 2027`, `H1 2027`, or the custom period start), `{name}` (source title). Examples: `Q{quarter} {year}` → `Q1 2027`; `{month_name} {year}` → `January 2027`.
- `@cline/db`: extend `queries/initiatives.ts` with `setInitiativeRecurrence`, `pauseInitiativeRecurrence` / `resumeInitiativeRecurrence`, `listInitiativeSeries(parentId)`, `previewInitiativeRecurrence` (next run + rendered title, no write).
- **Jobs** (`packages/db/src/jobs/initiative-recurrence.ts`) executed (a) lazily on initiative list/detail loads guarded by a Postgres advisory lock and (b) by `apps/web/src/app/api/internal/cron/initiative-recurrence/route.ts` secured with existing `CRON_SECRET` (same pattern as Phase 4 cycles / Phase 8 usage; no new Compose service). Worker: select due unpaused sources (`next_run_at <= now()`), compute `period_key`, `INSERT` the run row first (`ON CONFLICT DO NOTHING` → skip), spawn the initiative, stamp `spawned_initiative_id` + `succeeded`, advance `recurrence_next_run_at`. Catch-up creates at most `MAX_RECURRENCE_CATCHUP` due periods, then advances `next_run_at` to the next future slot. Audit every spawn.

### 9.3 apps/web
- **Initiative detail / settings panel** on `initiatives/[id]/page.tsx`: a **Recurring / Scheduled** toggle; when enabled, compact controls for cadence (monthly, quarterly, semi-annual, annual, custom interval), title pattern (with token helper + live preview), description template (prefilled from current description), timezone (defaults to workspace tz), default status, and pause/resume. Match Linear dark-mode styling (Circle/Linear density, `tokens.css`, compact typography).
- **Indicator:** a subtle recurrence glyph + "Next: <date>" on the source in the initiatives table (`initiatives/page.tsx`) and on the detail header; spawned instances show a "Part of series" / "From: <parent>" link. Paused sources show "Paused" instead of the next-run date.
- Server actions in `lib/actions/initiatives.ts` (extend); every mutation audited.

### 9.4 services/mcp
Full MCP-everything surface (§B.2 Item 66) in `services/mcp`, with `zod` validation, `requireUser()` / `requireAdmin()` as appropriate, and audit logging:
`get_initiative_recurrence`, `set_initiative_recurrence`, `pause_initiative_recurrence`, `resume_initiative_recurrence`, `list_initiative_series`, `preview_initiative_recurrence`. No uncovered UI-only path.

### 9.5 Verification (Phase 9)
- [ ] Enabling Recurring / Scheduled on an initiative persists cadence, title pattern, timezone, and a future `next_run_at`; disabling clears the schedule without deleting past instances.
- [ ] Worker (cron + advisory-lock lazy path) creates exactly one new initiative per period; re-running the worker / restarting mid-run does not duplicate (`UNIQUE(parent_id, period_key)`).
- [ ] Spawned initiative title renders tokens (`Q{quarter} {year}`, `{month_name} {year}`); description, owner, projects, icon, color, and default status are copied; `recurrence_parent_id` points at the source; the instance is not itself recurring.
- [ ] Pause skips due runs without losing config; resume continues from the next future slot (no burst of duplicates).
- [ ] Timezone: a quarterly source in the workspace tz rolls at the local period boundary, not UTC midnight if they differ.
- [ ] UI: toggle + cadence/pattern controls on the detail/settings panel; next-run indicator on list + detail; Linear dark-mode parity.
- [ ] MCP tools cover get/set/pause/resume/list series/preview; unauthorized callers rejected; mutations audited.
- [ ] Baseline checks.
- **Commit:** `feat(phase-9): recurring and scheduled initiatives`

---

### §B.12B Cross-Board Canonical Status Mapping & Per-User Per-Board View Persistence (Item 68)

**Problem.** Different boards and projects can assign custom workflows with heterogeneous status sets (for example, Board A has `Backlog → Todo → Done`, while Board B adds `In Progress` and `QA Review`). Cross-board surfaces (My Issues, Project Issues spanning multiple teams/boards, Saved Views, and multi-board Kanban/List/Gantt views) need a coherent status model without flattening or destroying board-native workflow semantics. In addition, a user’s chosen display mode (`list` | `board` | `gantt`) currently resets or applies globally instead of remembering their preference per board/surface.

1. **Canonical Status Mapping Layer (`@cline/config` + `@cline/db`):**
   - Define a fixed canonical display status set aligned with workflow categories: `backlog`, `unstarted` (Todo), `started` (In Progress), `completed` (Done), and `canceled` (Canceled).
   - Every custom workflow state already carries a `category` (`backlog` | `unstarted` | `started` | `completed` | `canceled`) and an optional explicit `canonicalStatus` override (defaulting to its `category`).
   - Provide a pure normalization helper `normalizeIssueStatus(issue, workflowMap)` that maps any board-native state into `{ canonicalKey, canonicalLabel, nativeStateId, nativeLabel, boardId, workflowId }` without mutating stored issue state.
   - **Cross-board drag/transition rules:**
     - In **Unified** mode, dragging an issue to a canonical column (e.g. `In Progress`) resolves the target board’s primary state in that canonical category; if the target board has no state in that category (e.g. Board A lacks `started`), either reject the drop with a clear inline tooltip/toast explaining the board’s workflow constraint or prompt to pick one of that board’s allowed states.
     - Moving across multiple states in the same category (e.g. `In Progress` vs `QA Review`) defaults to the first ordered state in that category unless the user picks a specific native state in the transition popover.
2. **Unified vs. Board-Native Display Toggle (Cross-Board Kanban, List, Gantt):**
   - Cross-board views default to **Unified** status grouping (canonical columns/groups: Backlog, Todo, In Progress, Done, Canceled), showing each issue’s board-native state name as a subtle secondary badge when it differs from the canonical label (e.g. `QA Review` inside `In Progress`).
   - Provide a compact **Status display: Unified | Board-native** toggle in the view toolbar:
     - **Unified:** collapses heterogeneous statuses into the 5 canonical buckets so Kanban columns, List groups, and Gantt swimlanes stay clean and comparable across boards.
     - **Board-native:** groups by `(board / workflow) → native states` (or shows all distinct native status columns/groups with board tags) so teams working across two bespoke pipelines can inspect exact native stages.
   - Single-board views always render that board’s native workflow states directly (no toggle clutter).
3. **Per-User, Per-Board View-Picker Persistence (`list` | `board` | `gantt` + `statusMode`):**
   - Persist each user’s selected view mode (`list`, `board`, `gantt`) and optional `statusMode` (`unified` | `native`) **per user, per view context** (keyed by `(userId, contextKey)` where `contextKey` is e.g. `board:<boardId>`, `team:<teamId>`, `project:<projectId>`, `my-issues`, or `view:<viewId>`).
   - Additive storage: either a lightweight `user_view_preferences` table (`user_id`, `context_key`, `view_mode`, `status_mode`, `group_by`, `updated_at`, unique on `(user_id, context_key)`) or a JSONB map on `user_preferences`, mirrored to `localStorage` for instant zero-flicker hydration on load and synced asynchronously via a server action + MCP tool (`set_view_preference` / `get_view_preference`) per Item 66.
   - Changing the view picker on Board A never alters Board B’s saved layout, and preferences follow the user across devices/sessions.
4. **Acceptance Criteria:**
   - Cross-board Kanban, List, and Gantt views render cleanly when combining boards with disjoint status sets, with zero orphaned/hidden issues.
   - Toggling **Unified ↔ Board-native** switches grouping immediately without losing filters or scroll context.
   - Switching between Kanban, List, and Gantt on Board A persists across reloads and across devices independently of Board B.
   - Spec only for now; implementation deferred to Phase 9.

## §B.13 Requirements Traceability Matrix (every captured requirement → phase)

| Requirement | Phase / section |
|---|---|
| Member management: invite/add, remove, block/suspend (history preserved) | 1.1, 1.3 |
| Org edit: workspace name + logo (R2) replacing static logo/"client" | 1.3, R1 |
| Email domain whitelisting; approved events controls | 1.1, 1.3, 1.4 |
| Invite links (create/copy/expire/revoke) | 1.1, 1.3 |
| Time zone + fiscal-year start (no regions, no URL) | 1.1, 1.3 |
| Team management (name, shortcode, visibility) | 1.1, 1.3 |
| Sub-teams (team-of-teams, ≤5 levels, inheritance, visibility) — *not "Circles"* | 1.1, 1.3, 4 (cycles inherit) |
| Linear sidebar IA (R1), settings rail (R5) | 1.3, §B.3 |
| Preferences (display name, first day, home view, send key, font size, pointer cursors, underline links, emoticons, disable animated, dark-only, Mermaid/UML) | 2 |
| Twemoji + frimousse emoji replacement; custom emojis | 2 |
| Notification management (toggles, channels, quiet hours, digest) | 2 (settings), 5 (delivery) |
| Full-page issue view (replaces drawer), estimates, multi-project linking, related/blocked-by/blocks, sub-issues, per-issue activity feed | 3 |
| Global label management | 3 |
| Issue templates; document templates | 3 |
| Documents view (tabs, groups, columns) | 3 |
| Global projects assignable to teams; project status workflow (Backlog/Planned/In Progress/Completed/Cancelled); project updates; projects table (R3) | 4 |
| Initiatives + sub-initiatives (statuses, health, rolled-up progress) | 4 |
| Custom saved views (sales view, global overview) | 4 |
| Jira-style workflow pipelines per project/board + optional release date | 4 |
| Tag releases (Sprints removed in favor of Cycles) | 4 (+5.4.7 GitHub tag) |
| Linear-style Cycles (sole timebox primitive) | 4 |
| Linear 1:1 parity target (products, projects, views, automation, teams) | 4, 5, 8.4 audit |
| Unified Inbox with webhook events (R4) | 5 |
| Branch-to-ticket auto-linking; repository-to-board sync | 5.4 |
| Bidirectional MR/PR ↔ task linking (no code review) | 5.4.3 |
| Member announcement channel; team notifications | 5.4 |
| Project update / status-change Discord webhooks | 5.4.6 |
| Security: passkeys, personal API keys, device sessions | 6 |
| Authorized OAuth applications page `[GOOD-TO-HAVE]` | 7.3 |
| Connected accounts: **MCP connectors `[MUST-HAVE]`**, GitHub, Calendar | 6 |
| Media manager | 6 |
| Public REST API (GraphQL not required) | 7 |
| OAuth apps platform | 7 |
| Agents Lean v1 (delegate, `app:assignable`/`app:mentionable`, webhook + MCP actions, human-in-the-loop); v2 deferred | 7 |
| Usage metrics dashboard (daily + per-user) | 8 |
| Full JSON export; Jira & Linear importers only | 8 |

| Custom deployment workflow & scripted stage actions (Deploy button, sandboxed JS/shell generic runner, settings UI) — Item 62 | 4 |
| Analytics, observability & release tracking: PostHog dashboard, OpenTelemetry API query, visual release tree/map (future integrations on Item 62) — Item 63 | 8 (extends 4) |
| Public roadmap (read-only, no login, opt-in per project/initiative/issue, shareable/custom URL) — Item 64 | 4 (extends Phase C public publish) |
| Per-issue time tracking (manual entry + optional timer; per-user & per-project rollups in usage dashboard) — Item 65 | 3 (entry/timer), 8 (rollups) |
| Full MCP exposure / MCP-Everything principle (all features & integrations exposed via MCP servers, no subset) — Item 66 | §B.2 (all 9 phases; esp. 6 & 7) |
| Recurring / scheduled initiatives (optional cadence toggle, title pattern, structure copy from parent, pause/resume, idempotent worker, MCP tools) — Item 67 | 9 (§B.12A) |
| Cross-board canonical status mapping (Unified vs. Board-native toggle) & per-user per-board view-picker persistence (Kanban/List/Gantt) — Item 68 | 9 (§B.12B) |

## §B.14 Execution Rules for the Implementing Agent

1. Read this file + `POLISH_PLAN.md` + `README.md`. Work **only on the phase you were assigned**; do not pre-build later phases (stub routes with `<EmptyState>` are the only exception, Phase 1).
2. Follow §B.2 conventions strictly; additive migrations; no `tenant_id`; audit every mutation.
3. Run the phase's verification checklist; fix failures before committing. Commit on `main` with the phase's commit message; stage only files you changed; **do not touch unrelated dirty files, `.env`, or `~/.grok`**.
4. Never stop, restart or build over the running `next dev` / sync / MCP processes (`pnpm typecheck` + `pnpm build:packages` only).
5. If something conflicts with Part A invariants or is ambiguous, prefer the invariant, record the decision as a short note in the phase's commit body, and continue; ask only for new vendors/services/deploy changes.
6. After finishing a phase, append a dated `### Phase N status` note at the bottom of this file (what shipped, deviations, follow-ups) in the same commit.

### Phase 1 status

2026-12-02. Shipped the workspace shell, `workspace_settings`, member suspend/remove, email-domain policy, invite links, teams and sub-teams (depth ≤ 5), the settings rail, and Administration pages for Workspace, Members, Teams, and Permissions. Later-phase destinations are stub routes. Verified with `pnpm build:packages`, `pnpm db:migrate` twice, and `pnpm --filter web typecheck` (sync and MCP typecheck also clean).

Deviations: `/my-issues` and `/teams/[key]/issues` render the existing board (mine / team filter) rather than an empty state. `/join/[token]` is a route handler so it can set the httpOnly cookie. Logo crop is a client 256×256 PNG; the server checks MIME and a 2MB cap (no sharp). Unsuspend does not restore a removed member. An empty domain list with `restrict_invites` still allows every domain. Suspend deletes sessions, so a later realtime call is 401 unless a session row remains (then 403). Creating a team is admin-only. The inbox unread badge is unwired until Phase 5. The global board still lists private-team issues; the sidebar tree and the team issues route hide teams the viewer cannot see.

### Phase 2 status

2026-12-02. Shipped user preferences, profile (display name, avatar, time zone), the notification matrix plus quiet hours and digest, custom emoji, Twemoji rendering, the frimousse picker, Mermaid/UML markdown diagrams, and the matching MCP tools. `pnpm build:packages`, `pnpm typecheck`, `pnpm --filter web typecheck`, and `pnpm db:migrate` (twice) passed. The `user_preferences` theme check rejects any value other than `dark`. The four new settings routes on the running dev server respond 307 to sign-in.

Deviations: Twemoji SVGs use the configured base `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/` instead of vendored files. First day of the week defaults to Monday. BlockSuite keeps native codepoints in the document and runs `twemoji.parse` on read-only views only. MCP has no session cookie until Phase 6, so the actor is `X-Cline-User-Id`, `X-Cline-User-Email`, `MCP_ACTOR_EMAIL`, or the earliest active admin. Bare `/` follows `default_home_view` only when the URL has no board, palette, or compose query. `slack_webhook_enc` is present and not writable. Notification delivery is Phase 5. Projects have no icons yet (Phase 4). The settings forms were not clicked through in a browser.

### Phase 3 status

2026-12-02. Shipped full-page issues at `/issues/KEY`, per-team keys with legacy `CLN-n` resolution, the activity feed, relations, sub-issues, resources, estimates, global labels, issue and document templates, team and project Documents views, and per-issue time entries (manual log plus a timer). `get_issue` returns relations, projects, and sub-issues, and the new MCP tools cover the same surface. `pnpm build:packages`, `pnpm --filter web typecheck`, `pnpm typecheck`, and `pnpm db:migrate` (twice) passed. A database smoke resolved `CLN-1`, issued `CLN-15` and `ENG-4`, rejected a self-link and a blocks cycle, then deleted those rows. New routes on the running dev server respond 307 to sign-in. The issue page, board navigation, and settings screens were not clicked through in a browser.

Deviations: The CLN team's `team_number` matches the global serial, so `/issues/CLN-n` stays the same issue. T-shirt sizes are stored as XS=1, S=2, M=3, L=5, XL=8, XXL=13. One running timer per user; starting another stops the previous. `createDocFromTemplate` lives in `queries/templates.ts`. Blank doc templates seed Yjs with `replaceDocumentPlainText` rather than a live BlockSuite room. Cycle stays editable. Sprint, Release, Milestone, and Delegate are placeholders. The Automations tab is an empty state. Activity includes a `team` type. Removing a resource writes `link_added` with `fromValue.removed`. Trash is audit-only and hidden from the board and counts. The board project filter includes non-primary `issue_projects` rows. Members can manage labels. Redis publish is best-effort and the feed polls every 8 seconds. `parseIssueKey` returns an object. Attachment resources are URLs until the Phase 6 media manager. MCP still has no session cookie. The running Next, sync, and MCP processes were left up, so the MCP dev server keeps its previous tool list until it restarts.

### Phase 4 status

2026-12-02. Shipped projects (R3 table at `/projects` and `/teams/[key]/projects`), initiatives and sub-initiatives (depth ≤ 5, multiple parents, cycle check, descendant rollup), saved views, Jira-style workflows with a seeded Release flow, tag releases, manual sprints, Linear-style cycles (burn-up, cooldown, rollover), sandboxed JavaScript and shell deploy scripts with Workspace Settings management and a contextual Deploy button, and a public roadmap at `/p/[slug]`. Migrations 0012 and 0013. MCP tools in `services/mcp/src/phase4-tools.ts` cover the same surface, including `list_projects`, `create_project`, `post_project_update`, `list_views`, `run_view`, `list_cycles`, `list_initiatives`, and `transition_issue`. `pnpm build:packages`, `pnpm --filter web typecheck`, `pnpm typecheck`, and `pnpm db:migrate` (twice) passed. `pnpm --filter @cline/mcp typecheck` passed after the last tool additions. A database smoke created a two-team project, walked project statuses, rolled a parent initiative to 1/2 (50%), refused a sixth nesting level, ran a 7-day team view, blocked an illegal workflow move, required a release date unless the caller skipped it, carried a sprint, generated one active and two upcoming cycles plus a burn-up, published a roadmap in-process (opt-in HTML, snapshot collision rejected, snapshot wins), then deleted those rows. The projects, initiatives, views, workflows, releases, sprints, cycles, scripts, and roadmap screens were not clicked through in a browser.

Deviations: Members can set roadmap visibility; publish stays admin. Members can manage project labels and templates. The milestone picker uses the primary project id. The project updates settings page has no Discord channel (Phase 5). Delegate still says agents arrive in Phase 7. Creating a release applies an archived workspace default after insert; a released default is left for an explicit mark-released action. A deploy run row is written after the script finishes, because `deploy_runs` allows only `succeeded` and `failed` and migration 0013 is already applied. Entering a stage or completing a sprint does not run a script; Deploy and `run_deploy` are explicit. MCP also exposes `preview_deploy_payload` and `get_deploy_script`. `create_project_template` updates an existing template when `id` is passed. Parent initiative rollup includes descendant projects. The already-running next dev process holds a stale `@cline/db` that lacks `renderPublishedRoadmap`, so a published roadmap slug returns 500 until that process is restarted. It was left running. A fresh Node process rendered the published HTML. A snapshot on the same slug returned 200 from the running server and wins over the roadmap. `"use server"` stays off the actions barrel. Cron uses `CRON_SECRET`, documented in `.env.example`; an empty value rejects every call. `.env` was not changed.

### Design system: 1:1 Linear parity

2026-12-02. Every screen copies Linear's dark UI one to one. Later phases follow these rules and reuse `apps/web/src/components/linear/` (`chrome.tsx`, `glyphs.tsx`, `picker.tsx`) instead of inventing chrome.

- Shell: near-black sidebar (`--sidebar`), content in an inset panel (`m-2`, `rounded-lg`, hairline border, one step lighter `--background`). Sidebar rows are 28px with 14px icons; section labels read `Workspace ▾` and `Your teams ▾` in normal case. Team rows have a colored square badge and icon sub-items.
- Page chrome: a 44px `TopBar` (breadcrumbs such as `Projects › [icon] Name`, then star and `···`; ghost actions such as `+ New project` on the right), then a 40px `SubHeader` with `PillTab`s (`All projects`, `Overview / Activity / Issues`, `Recent / My documents / Shared with me`) and 28px `IconButton`s (filter, display, side panel) on the right.
- Type and color: 13px body, 12px meta and table headers, 22px semibold titles. Muted text is `#8a8f98`-ish (`--muted-foreground`), hairlines are `border-border/70`, and the accent is `#5e6ad2`. No uppercase or tracking-wide labels, no big blue primary buttons (primary fill only for the final submit in a modal), no form grids, no helper paragraphs under titles.
- Tables: CSS-grid rows, single line, 36px tall, `border-border/40` separators, hover `bg-accent/50`, the whole row is a link. Collapsible group headers read `Label  count`. Empty states are one muted line (`No projects`).
- Properties: rounded-full property pills (`propertyPillClass`) that open a `Picker` command popover: search placeholder (`Set lead...`, `Change teams...`), shortcut hint on the right, grouped options with icons, a check for single select, checkboxes plus counts for multi select.
- Glyphs: `ProjectGlyph` (colored cube), `HealthGlyph` (dashed circle `No updates`, colored pulse for On track, At risk, Off track), `PriorityGlyph` (`···`, 1 to 3 bars, orange `!` for urgent), `StatusRing` (pie ring by status category), `MiniSparkline`, `DiamondGlyph` (milestones). Dates use `formatLinearDate` (`Jan 7th, 2027`). Target dates turn orange within 7 days and red when overdue.
- Detail pages: a centered 740px column, a 32px tinted icon tile, an inline-editable title and summary, the pill row, then collapsible sections (`Resources ▾`, `Milestones`) and subtle bordered cards. Activity is a rounded composer card plus month headings and one-line timeline events (`Actor changed status from Backlog to In Progress · Nov 30`).
- Data: no schema changes for chrome. When a Linear field has no backing column (project members, project description, project comments), leave it out or render Linear's empty state. Never fake data.

### Phase 5 status

2026-12-02. Shipped the split Inbox (Priority / Other, embedded `IssueView`, j/k, e, u, snooze), unread badge (SSR plus 15s poll and SSE when `REDIS_URL` is set), notification delivery that honours the Phase 2 matrix, quiet hours, and digest, announcements, branch auto-link, repo-to-board sync, pull-request linking, Discord project webhooks, Pulse, Reviews, and Automations. Migration `0014_inbox_sync`. MCP tools live in `services/mcp/src/phase5-tools.ts`, including `list_inbox`, `mark_notification_done`, `create_announcement`, and `list_linked_prs`. `pnpm build:packages`, `pnpm typecheck`, `pnpm --filter web typecheck`, `pnpm db:migrate` (twice), and `notify.test.ts` passed. No GitHub, Discord, or email sends were made. The running Next, sync, and MCP processes were left up. Inbox, Pulse, Reviews, Automations, announcements, and settings screens were not clicked through in a browser.

Deviations: `external_links.reviewer_logins` records reviewers so Reviews can match `users.github_login`. `inbox_events.delivery_id` makes webhook replays idempotent. Branch auto-link and repo sync are workspace flags, not a separate automations table. Quiet hours reuse `snoozed_until`. `branch_linked` and `pr_linked` follow the `pr_review` toggle; `webhook_event` follows `team_update`. Turning in-app off still stores a hidden notification so deliveries can reference it. The badge polls because Upstash REST cannot subscribe; `/api/inbox/stream` returns 503 without `REDIS_URL`. GitHub comments, tags, repo import, and webhook install run only when an admin invokes them and a token is stored. Better Stack incidents with no team notify active admins. Team and project announcements are filtered `/announcements` links, not extra tabs. `notification_deliveries.channel` includes `discord`. `"use server"` stays off the actions barrel. `.env` was not changed.

### Phase 6 status

2026-12-02. Shipped passkeys, personal API keys (`cln_pat_<prefix>_<secret>`, shown once, stored as a hash), device sessions (`revoked_at`, throttled `last_active_at`), MCP connectors (user and workspace, secrets encrypted, SSRF guard), GitHub and Google Calendar connected accounts, the Slack notification webhook, and the media manager. Migration `0015_security_connectors`. Settings: `/settings/account/security`, `/settings/account/connections`, `/settings/administration/security`, `/settings/administration/mcp`, `/settings/administration/media`, and `/media`. MCP auth accepts a personal API key in addition to `MCP_API_KEY` and the IP allow-list, and tool scopes are enforced in `services/mcp/src/scopes.ts`. Phase 6 tools include `list_passkeys`, `rename_passkey`, `remove_passkey`, `list_api_keys`, `create_api_key`, `revoke_api_key`, `list_sessions`, `revoke_session`, `connectors_list`, `connectors_list_tools`, `connectors_call_tool`, `set_security_policy`, `revoke_all_sessions`, `media_list`, and `media_delete`. `pnpm build:packages`, `pnpm --filter @cline/mcp typecheck`, and `pnpm db:migrate` twice passed. `pnpm --filter web typecheck` fails only in untracked `apps/web/src/lib/actions/team-settings.ts` from the other session. Phase 6 files are clean.

Verification: private MCP URLs (`http://127.0.0.1`, `https://127.0.0.1`, link-local, RFC1918, userinfo) are refused with `{ production: true, allowPrivate: false }` and nothing is connected. `generateApiKey` matches `hashToken`. `encryptSecret` round-trips and the ciphertext does not contain the plaintext. An in-process PAT authenticated, then failed after revoke; the hash column did not contain the secret; the test row was deleted. Inserting and deleting a passkey left `users.oidc_subject` unchanged. A device session listed IP `203.0.113.9` and disappeared after revoke; that row was deleted. `GET /api/auth/whoami` and a bogus `cln_pat_` bearer returned 401. `POST /api/auth/passkeys/login/options` returned 200 on the running dev server, and `/login` rendered "Sign in with passkey". No GitHub, Google, or remote MCP call was made.

Deviations: passkey registration stays in the browser; MCP can list, rename, and remove. Whoami is `GET /api/auth/whoami` because `/api/v1` is Phase 7. Middleware allows `/api/auth/passkeys/login`, `/api/auth/whoami`, and `/api/auth/calendar/callback` through without a session cookie; those handlers still authenticate. Calendar linking sets an issue due date. `media_links` lives in `schema/media.ts`. Connectors also store `allowed_roles` and `last_error`. `size_bytes`/`mime` were added beside `byte_size`/`content_type`. `uploaded_by` already existed. Link refresh scans `docs.plain_text`, not `doc_yjs` bytes. Dev allows private MCP hosts unless `NODE_ENV=production` (override with `ALLOW_PRIVATE_MCP_HOSTS=1`). Optional env: `ALLOW_PRIVATE_MCP_HOSTS`, `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET` (`.env` was not edited). R2 delete skips when R2 is unconfigured (`deleteStoredObject` is already on main from the upload-proxy commit). Authorized applications is a placeholder. Extra audits: `passkey.renamed`, `github.account_linked`/`unlinked`, `calendar.connected`/`disconnected`/`linked`, `slack.webhook_set`, `mcp_connector.tested`/`updated`, and `workspace.updated` for the security policy. The board command opens `/issues/<key>?mcp=1`. The running Next, sync, and MCP processes were left up, so the MCP process will not list the new tools until it restarts. Browser passkey ceremony, a live connector call, and the media grid were not clicked through. `"use server"` stays off the actions barrel.

### Phase 7 status

2026-12-02. Shipped `/api/v1` (personal API keys and OAuth access tokens), OAuth apps (authorization code + PKCE S256, confidential client secret, exact redirect URIs, hashed tokens, refresh rotation, revoke, introspect), the administration API and Applications pages, authorized applications on account security, issue delegation, agent comment kinds, signed outbound webhooks, and the matching MCP tools. Migration `0016_api_oauth_agents`. `pnpm build:packages`, `pnpm --filter web typecheck`, and `pnpm db:migrate` twice passed. An in-process smoke created, listed, updated, and commented on an issue with a PAT, covered labels and projects, cursor pagination, 401/403/429, and OpenAPI 3.0.3. It rejected a redirect mismatch and `plain` PKCE, exchanged an S256 code, rotated a refresh token and revoked the family on replay, verified `Cline-Signature` on `issue.mentioned` and `issue.delegated` against a localhost listener, posted thought/question/response comments, denied Done and reassignment, revoked an authorization, and failed a delivery after the app kill switch. A plain create sent no webhook. No GitHub, Google, or remote MCP call was made. `curl` to the already-running Next process on port 3000 timed out with no body; that process was left up. The screens were not clicked through in a browser.

Deviations: API call counts are Redis keys (`usage:api_calls:<day>`), not the Phase 8 `usage_daily` table. List cursors are applied in memory. Rows without `createdAt` use a stable stamp only for the cursor and omit it from the payload; documents use `updatedAt` and cycles use `startsAt`. Public issue state is the four legacy workflow states. `Cline-Delivery` is a header, because the signature covers the JSON body that was sent. Redis rate-limit and usage counters are get-then-set. Agent-authored comments do not fan out further `@` mentions. App logo is a media id, with no crop UI. Extra columns: `oauth_apps.updated_at`, `oauth_tokens.previous_refresh_hash`, `oauth_tokens.refresh_expires_at`, `webhook_deliveries.last_error`. GraphQL is omitted. User revoke records both `oauth.authorization_revoked` and `oauth.revoked`. Question notifications reuse inbox type `comment`. `cookies()` outside a Next request is treated as no session. A disabled OAuth app fails client authentication. OpenAPI is rate-limited by IP. The delegate control in `issue-properties.tsx` was committed without the other session's picker `action` props; those edits stay unstaged in the working tree. `"use server"` stays off the actions barrel. `.env` was not changed. No `tenant_id`. The running Next, sync, and MCP processes were left up, so the MCP process will not list the new tools until it restarts.

### Phase 8 status

2026-12-03. Shipped the usage dashboard at `/settings/administration/usage` (date range, summary cards, `DailyBars`, per-user breakdown and drill-down, limit warnings, time-entry rollups), cron `GET`/`POST /api/internal/cron/usage`, full JSON workspace export, and Jira plus Linear file importers (JSON and CSV). Migration `0017_usage_export_import`. MCP tools in `services/mcp/src/phase8-tools.ts`: `get_usage`, `set_usage_limit`, `list_usage_limits`, `start_workspace_export`, `get_workspace_export`, `list_workspace_exports`, `preview_import`, `run_import`, `list_import_jobs`, `get_import_job`. Audits: `usage.limit_updated`, `export.created`, `export.downloaded`, `import.previewed`, `import.completed`, `import.failed`. `pnpm build:packages`, `pnpm db:migrate` (twice; second run applied nothing new), and `pnpm --filter web typecheck` passed. Earlier `pnpm --filter @cline/mcp typecheck` and `pnpm --filter @cline/ui typecheck` also passed.

Verification: an in-process smoke printed `usage ok series=30 api=1 storage=167413 users=1 timeUsers=0`, `export ok tables=83 usage_daily=27`, `redis-off ok`, `jira import ok`, `linear import ok`, then `smoke ok`. Export row counts matched `SELECT count(*)`. Secret columns and `export_jobs.payload` were absent with `includeSecrets` false. Jira ADF became markdown containing `**Hello**` (state In Progress, priority high, source `jira`). Linear markdown passed through and `unstarted` mapped to Todo (source `linear`). Re-runs created no duplicate issues. Dry-run wrote no imported entities; the `import_jobs` row was removed in cleanup. A child process with `REDIS_URL` and the Upstash variables unset still incremented usage and left the parent Redis available. `curl` of the already-running Next process returned `307` for `/settings/administration/usage` in about 5ms. `EXPLAIN` on projects was `Seq Scan` (cost 0.00..1.03, 3 rows) even with `projects_team_idx`, because the table is tiny. Inbox `EXPLAIN` was `Limit` (cost 1.02..1.02). `docs/linear-parity.md` is included. Screens were not clicked through in a browser. No outbound third-party call was made. R2 is configured here, so `createWorkspaceExport` was skipped and the JSON document was checked in memory with `buildWorkspaceExport`.

Deviations: `usage_daily` uses a surrogate `id` plus two partial unique indexes (`user_id IS NOT NULL` and `user_id IS NULL`). Postgres cannot put NULL in a primary key, and `UNIQUE NULLS NOT DISTINCT` was not used. `bumpUsage` writes Postgres first and buffers in Redis only when that write fails. Gauges `storage_bytes` and `media_files` are snapshots, not increments. The media insert path in `r2.ts` was left untouched (other session); gauges come from `snapshotStorage` on dashboard load, export, and the usage cron. `doc_edits` can count both `updateDoc` and `saveYjsSnapshot`. The `issues_updated` backfill attributes the user via `created_by`. `export_jobs` gained `include_secrets`, `payload`, and `storage` (`r2` or `database`). Exports do not write the local upload disk. The envelope also stores `includeSecrets` and `counts`. `export_jobs.tables` is a count map. `export_jobs.payload` is always omitted from the snapshot. `passkeys.credential_id` is redacted with the other secret columns. A dry-run still inserts an `import_jobs` row and no imported entities. Credentials from the wizard are ignored and never stored. Live Jira REST and Linear GraphQL are not implemented. Item 63 (PostHog, OpenTelemetry, release tree) is deferred. `mapWorkflowState` checks `unstarted` before `started`, so Linear "unstarted" stays Todo. `BoardIssue` does not select `source` or `external_key`; those columns are set on the row. `projects_created` instrumentation is already on main inside `9ffc249`. The actions barrel already re-exports the three usage actions and still has no `"use server"` directive. Settings catch-all `PHASES` is empty; `phase-stub.tsx` remains for routes that are still unimplemented. nginx and docker-compose were not changed. `.env` was not changed. No `tenant_id`. The running Next, sync, and MCP processes were left up, so the MCP process will not list the new tools until it restarts. GraphQL stays out of scope.

### Phase 8 completion status

2026-12-03. The six remaining Phase 8 items:

1. **Item 63 OpenTelemetry and release tree — done** (`c7fdd73`). Migration `0019_otel_query` adds `workspace_settings.otel_base_url` and `otel_auth_enc`. Admins configure a Jaeger, Tempo, or SigNoz-compatible base URL and optional auth header at `/settings/integrations/opentelemetry`. The header is encrypted and is omitted from the query response and from audit metadata. `GET /api/integrations/otel/query` proxies read-only service and trace queries and returns a not-configured state until a URL is saved. Release pages show a dev → staging → prod map from existing `deploy_runs` plus linked issues. MCP tools: `get_otel_config`, `set_otel_config`, `list_otel_services`, `list_otel_traces` (admin) and `get_release_tree`. PostHog stayed with the other session.
2. **Usage counters — done** (`e592cb9`). Every `/api/v1` call fire-and-forgets `noteUsageMetric("api_calls")` into `usage_daily`. `mcp_calls`, `webhook_events`, and logins (OIDC, passkeys, dev login) were already instrumented. Media insert and delete call `snapshotStorage()`.
3. **Time-tracking rollups — done** (`e592cb9`). `/settings/administration/usage` has sortable, date-range-aware per-user and per-project logged-time tables.
4. **Live importers — done** (`6cfa994`). Jira Cloud REST v3 takes a site URL, email, and API token. Linear uses a read-only API key against `https://api.linear.app/graphql`. Both paginate, retry 429/503, and map into the existing file parsers. A file wins over live credentials. Secrets are not stored, logged, or sent to MCP import tools. `importers/live.test.ts` covers pagination, auth headers, and redaction with a fake fetch.
5. **§8.4 hardening — done** (`d1d6bcd`). `/api/v1` admin routes reject a non-admin role even when the token scope list is null. Phase 8 and OpenTelemetry admin tools are in `ADMIN_TOOLS`. Suspended accounts are sent to `/suspended` from administration settings. `GET` and `POST /api/internal/cron/[job]` still require a non-empty `CRON_SECRET`. README and `.env.example` document `CRON_SECRET`, `ALLOW_PRIVATE_MCP_HOSTS`, GitHub, Twemoji, and OpenTelemetry (workspace setting, no env var). The "unimplemented stub" README section and `phase-stub.tsx` are removed. Unknown settings URLs show an empty state.
6. **§8.5 verification — done.** In-process smoke: `usage ok series=30 api=10 users=1 timeUsers=0 timeProjects=0`, `export ok tables=82 usage_daily=27 issues=49` (issues matched `SELECT count(*)`; `token_hash`, `key_hash`, `client_secret_hash`, and `otel_auth_enc` were absent). Jira and Linear file imports each created one issue; the rerun created zero. Dry-run left `wrote` false. A file plus a Jira token did not call the network and the job JSON did not contain the token. `redis-off ok api=11` with `REDIS_URL` and the Upstash variables empty. Smoke teams `P8SMK` and `P8LIN` were deleted. `pnpm build:packages`, `pnpm --filter @cline/db --filter @cline/helpers --filter @cline/integrations --filter @cline/mcp typecheck`, and `pnpm --filter web typecheck` passed (web exit 0). `pnpm db:migrate` twice applied `0019_otel_query`. Unit tests: `release-tree.test.ts`, `otel.test.ts`, `importers/live.test.ts` (10 passed).

Deviations for this completion pass: OpenTelemetry lives on `workspace_settings` because `integration_connections.provider` does not include it. Release environments are inferred from the workflow state name, category, script name, and a short stdout slice. The trigger text `workflow_stage` is not an environment. `bumpUsage` still writes Postgres first and buffers Redis only when that write fails. Storage gauges remain snapshots. A dry-run still inserts `import_jobs` and no imported entities. Live Jira and Linear were exercised with a fake `fetch`, not a third-party site. Screens were not clicked in a browser. nginx and docker-compose were unchanged; the cron route checks the secret. `.env` was not committed. No `tenant_id`. The running Next, sync, and MCP processes were left up, so MCP will not list the new tools until that process restarts. GraphQL stays out of the public API. PostHog files, `packages/config` PostHog keys, and the app sidebar were not edited.

### Phase 2 / MEO-62 integrations

Workspace integrations in `packages/integrations/src/providers`. Credentials are encrypted in `integration_connections`. Status is built and live against the vendor HTTP API, and untested against a real tenant unless noted.

| Provider | Auth | Status |
| --- | --- | --- |
| github, gitlab, notion, figma, google_sheets, sentry, dash0, datadog, incident_io, sumo_logic, betterstack, posthog, jam, loom, zendesk, triggerdev, discord, warp, cursor_mcp | token, oauth, or webhook as each provider file declares | built-live-untested |
| airtable | personal access token | built-live-untested. Upsert on `Cline ID`, cron `airtable`, `POST /api/integrations/airtable/sync` |
| vanta | OAuth client credentials, token kept in memory | built-live-untested. Cron `vanta` |
| drata | Bearer API key plus region host | best-effort. Monitors endpoint, then controls. Cron `drata` |

Slack and Google Calendar stay on their existing connections and are listed beside the catalog by `list_integration_providers`. Airtable, Vanta, and Drata do not add environment variables; admins paste secrets in Settings. Cron jobs use the existing `CRON_SECRET`.
