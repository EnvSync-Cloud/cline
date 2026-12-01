# Cline — Coding Agent Specification

This document is the **binding specification** for implementing Cline. It is derived from the architecture plan at `~/linear-clickup-clone/plan.md`, rewritten as a strict coding-agent contract — not informal notes.

A coding agent working in this repository MUST treat the sections below as authoritative. If a requested change conflicts with this document, stop and ask the user before proceeding.

---

## 1. End Goals

Cline is a **single-org internal tool**. There is one tenant and multiple users. There are no `tenant_id` columns, no tenant isolation layers, and no multi-tenant product surface.

The finished product MUST deliver all of the following:

- **Linear-style Kanban and issue tracking**, with fixed workflow states, cycles, and labels; keyboard-first interaction; optimistic updates; and a slide-over issue detail drawer.
- **BlockSuite collaborative docs**, used as the single rich-text surface for both issue descriptions and standalone documents, with Yjs CRDT sync through a Hocuspocus WebSocket server that authenticates and authorizes every connection and persists documents to Postgres.
- **OIDC authentication + SMTP invites**. Access is gated by an invite table. Invites are single-use SMTP links. There is no self-serve signup.
- **Signed inbound webhooks** for GitHub (PR and branch events that can drive issue state transitions) and Better Stack (auto-create incident issues).
- **Append-only audit log fan-out** to Discord and email. The `audit_logs` table is append-only and is the source of outbound audit/notification events.
- **Cloudflare R2 media storage**. R2 is the S3-compatible object store for images and file attachments. Next.js API routes mint presigned upload URLs so the browser uploads directly to R2. Object keys are stored in Postgres, keyed to the owning doc or issue. BlockSuite image and attachment blocks use a custom upload handler that requests those URLs and persists the keys.
- **Upstash Redis cache + pub-sub, with graceful fallback**. Redis is used only for caching (extracted doc text, search results) and Pub/Sub (Hocuspocus presence and lightweight event fan-out / cache invalidation). Redis Streams are not used. If Redis is unavailable, cache misses fall back to Postgres; core reads, writes, and editing MUST NOT hard-fail.
- **MCP server** as a separate Node process supporting STDIO locally and HTTP at `/mcp` behind Nginx, authenticated with an API key and/or IP allowlist, exposing issue and doc tools.
- **Public read-only board/doc publishing**. Visibility is `internal` by default and `public` opt-in. Public views are isolated, unauthenticated, read-only routes that serve a **published snapshot** (static HTML/MDX export), never a live Yjs document, and MUST strip internal metadata (assignees, cycle points, internal labels). The public view MUST NOT share the React tree with the authenticated app.

Supporting platform constraints that are part of the end state:

- **Monorepo** housing `apps/web`, `services/sync`, and `services/mcp`.
- **Frontend**: Next.js + React + TypeScript + Tailwind CSS + shadcn/ui. Visual base is Circle (`ln-dev7/circle`). Board columns use Dice UI Kanban (`@diceui/kanban`). Command palette and issue drawer use shadcn `Command` and `Sheet`.
- **Database**: a single Postgres instance (Neon in production; Compose Postgres locally). Search is ParadeDB (`pg_search`) BM25 inside Postgres.
- **Deployment**: Docker Compose with an Nginx reverse proxy (`/mcp` → MCP, `/ws` → sync, `/` → Next.js). Not Cloudflare Workers.

---

## 2. Acceptance Criteria per Phase

Work proceeds in the three phases below. A phase is not done until every criterion in that phase is met. Do not start a later phase's product features until the prior phase's acceptance criteria are satisfied, unless the user explicitly redirects the order.

### Phase 1 — Editor & Kanban Core

- Kanban board with **fixed** workflow states only: `Backlog`, `Todo`, `In Progress`, `Done`.
- Issues support **cycles** and **labels**.
- Keyboard-first UX in the spirit of Kanbi (Naresh-Khatri/kanbi): **fractional card ordering** persisted in Postgres, **global shortcuts**, and a **command palette**.
- Global shortcut hook covers at least: `c`, `j/k`, `s`, `1–4`, and `Cmd+K` (command palette).
- Optimistic updates on the board; issue detail opens in a slide-over drawer (shadcn `Sheet`).
- Visual shell follows Circle's Linear-inspired layout (sidebar, dense dark-mode styling, issue list/board aesthetics). Board columns use `@diceui/kanban`.
- **BlockSuite** is the editor for both issue descriptions and standalone docs, wrapped in a thin React component and themed with shadcn CSS tokens. BlockSuite versions are pinned.
- Real-time collaboration uses **Yjs**, synced through **Hocuspocus**, with authentication checks on the sync server and persistence to Postgres (use a direct / unpooled connection for long-lived sync writes when talking to Neon).
- Postgres schema exists for users, invites, issues, states, cycles, labels, the doc tree, Yjs snapshots, media object keys, and `audit_logs`.
- The schema contains **zero** `tenant_id` columns (or equivalent tenant-isolation fields) anywhere.

### Phase 2 — Auth, Webhooks & Audit Log

- **OIDC SSO** (Google, GitHub, or a custom IdP — wire the IdP the user names; if unspecified, ask before choosing).
- Access is **invite-gated**: a user cannot sign in unless they have a valid invite.
- Invites are **single-use SMTP links**. There is no self-serve signup path, public registration form, or open allowlist bypass.
- **Signed** inbound GitHub webhooks handle PR and branch events and can transition issue state.
- **Signed** inbound Better Stack webhooks auto-create incident issues.
- An append-only `audit_logs` table records security- and product-relevant events and **streams outbound** to Discord and email. Rows are never updated or deleted as part of normal operation.

### Phase 3 — Folder/Doc Hierarchy, Review, Search & Public Publish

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
- **No ClickUp-style custom views** (user-defined view builders, arbitrary saved board layouts beyond the fixed Linear-style Kanban and the doc tree specified above).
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
