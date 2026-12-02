/**
 * Static content for the demo seed (`seed-demo.ts`). Dates are expressed as day offsets from "today"
 * so the demo always looks current. Keys are stable: they feed the deterministic ids.
 */
import type { HealthValue, ProjectPriority, WorkflowCategory } from "@cline/config/constants";

export type PersonKey = "O" | "A" | "M" | "S";
export type DemoState = "Backlog" | "Todo" | "In Progress" | "In Review" | "Done" | "Canceled";
export type CycleRef = "done" | "act" | "next" | "later" | "none";

export const DEMO_USERS: { key: Exclude<PersonKey, "O">; email: string; name: string }[] = [
  { key: "A", email: "arjun.mehta@demo.cline.app", name: "Arjun Mehta" },
  { key: "M", email: "maya.chen@demo.cline.app", name: "Maya Chen" },
  { key: "S", email: "sofia.alvarez@demo.cline.app", name: "Sofia Alvarez" },
];

export const NEW_TEAMS = [
  { key: "DES", name: "Design", color: "#bb6bd9", description: "Product design, design system and brand." },
  { key: "PLT", name: "Platform", color: "#26b5ce", description: "Infrastructure, reliability and developer tooling." },
] as const;

/** Teams that get cycles turned on. The weeks value is the cycle length. */
export const CYCLE_TEAMS: { key: string; durationWeeks: number }[] = [
  { key: "ENG", durationWeeks: 2 },
  { key: "DES", durationWeeks: 1 },
  { key: "PLT", durationWeeks: 2 },
];

/** Existing labels (Bug, Feature, Docs, Polish) are reused. Only the missing ones are created. */
export const LABELS: { name: string; color: string; description: string }[] = [
  { name: "Bug", color: "#eb5757", description: "Something is broken" },
  { name: "Feature", color: "#5e6ad2", description: "New capability" },
  { name: "Docs", color: "#4cb782", description: "Documentation" },
  { name: "Polish", color: "#f2c94c", description: "Small quality improvements" },
  { name: "Performance", color: "#f2994a", description: "Speed and resource usage" },
  { name: "Security", color: "#d6336c", description: "Security hardening and reviews" },
  { name: "UX", color: "#bb6bd9", description: "User experience and interaction design" },
  { name: "API", color: "#2d9cdb", description: "Public API surface" },
  { name: "Infra", color: "#8c9a3a", description: "Infrastructure and operations" },
  { name: "Tech debt", color: "#95a2b3", description: "Cleanup and refactors" },
];

export const WORKFLOW_NAME = "Product Delivery";
export const WORKFLOW_STATES: { name: DemoState; category: WorkflowCategory; color: string; initial?: boolean }[] = [
  { name: "Backlog", category: "backlog", color: "#6b7280", initial: true },
  { name: "Todo", category: "unstarted", color: "#5e6ad2" },
  { name: "In Progress", category: "started", color: "#f2c94c" },
  { name: "In Review", category: "started", color: "#bb6bd9" },
  { name: "Done", category: "completed", color: "#4cb782" },
  { name: "Canceled", category: "canceled", color: "#95a2b3" },
];

export type ProjectSpec = {
  key: string;
  team: string;
  extraTeams: string[];
  name: string;
  summary: string;
  icon: string;
  color: string;
  health: HealthValue;
  priority: ProjectPriority;
  lead: PersonKey;
  startOffset: number;
  targetOffset: number;
  milestones: { key: string; name: string; description: string; offset: number; done?: boolean }[];
};

export const PROJECTS: ProjectSpec[] = [
  {
    key: "api",
    team: "ENG",
    extraTeams: ["PLT"],
    name: "Public API v1",
    summary: "A stable, versioned REST API with OpenAPI docs, SDKs and webhook tooling for customers and integrations.",
    icon: "🔌",
    color: "#2d9cdb",
    health: "on_track",
    priority: "high",
    lead: "A",
    startOffset: -35,
    targetOffset: 25,
    milestones: [
      { key: "beta", name: "Beta endpoints", description: "Issues, projects and cycles endpoints behind a beta flag.", offset: -10, done: true },
      { key: "spec", name: "OpenAPI spec published", description: "Public OpenAPI 3.1 document and Swagger UI.", offset: 6 },
      { key: "ga", name: "GA launch", description: "Versioning policy, SDKs and launch announcement.", offset: 25 },
    ],
  },
  {
    key: "rtc",
    team: "ENG",
    extraTeams: [],
    name: "Realtime Collaboration",
    summary: "Multiplayer editing with presence, offline merge and conflict-free sync across documents and issues.",
    icon: "⚡",
    color: "#f2994a",
    health: "at_risk",
    priority: "urgent",
    lead: "O",
    startOffset: -45,
    targetOffset: 12,
    milestones: [
      { key: "presence", name: "Presence & cursors", description: "Avatars, live cursors and selection sharing.", offset: -14, done: true },
      { key: "offline", name: "Offline merge", description: "Edits made offline merge cleanly on reconnect.", offset: -3 },
      { key: "load", name: "Load test: 500 editors", description: "Websocket gateway holds at 500 concurrent editors.", offset: 12 },
    ],
  },
  {
    key: "ds",
    team: "DES",
    extraTeams: [],
    name: "Design System 2.0",
    summary: "Tokens, primitives and documentation that make every surface of Cline feel like one product in light and dark.",
    icon: "🎨",
    color: "#bb6bd9",
    health: "on_track",
    priority: "medium",
    lead: "M",
    startOffset: -24,
    targetOffset: 40,
    milestones: [
      { key: "tokens", name: "Tokens & primitives", description: "Color, spacing and elevation tokens shipped.", offset: -5, done: true },
      { key: "audit", name: "Component audit", description: "Every shared component reviewed against WCAG 2.2 AA.", offset: 9 },
      { key: "docs", name: "Docs site launch", description: "Storybook docs site published for the whole company.", offset: 40 },
    ],
  },
  {
    key: "rel",
    team: "PLT",
    extraTeams: [],
    name: "Platform Reliability",
    summary: "SLOs, alerting and failure drills so the platform stays fast and available as usage grows.",
    icon: "🛡️",
    color: "#eb5757",
    health: "off_track",
    priority: "urgent",
    lead: "S",
    startOffset: -50,
    targetOffset: -4,
    milestones: [
      { key: "alerts", name: "Alerting baseline", description: "On-call rotation and alert routing live.", offset: -12, done: true },
      { key: "slo", name: "SLO dashboards", description: "Burn-rate dashboards for API and sync.", offset: -4 },
      { key: "chaos", name: "Chaos drills", description: "Redis and Postgres failover drills completed.", offset: 16 },
    ],
  },
  {
    key: "onb",
    team: "CLN",
    extraTeams: ["DES"],
    name: "Onboarding Revamp",
    summary: "A guided first-run experience that gets a new workspace to its first shipped issue in under ten minutes.",
    icon: "🚀",
    color: "#4cb782",
    health: "at_risk",
    priority: "high",
    lead: "M",
    startOffset: -18,
    targetOffset: 30,
    milestones: [
      { key: "welcome", name: "New welcome flow", description: "Checklist, sample workspace and invite step.", offset: 3 },
      { key: "templates", name: "Checklist & templates", description: "Role-based templates for common team setups.", offset: 14 },
      { key: "activation", name: "Activation experiments", description: "A/B test the first-run funnel.", offset: 30 },
    ],
  },
];

export type IssueSpec = {
  k: string;
  team: string;
  proj: string;
  title: string;
  st: DemoState;
  pri: "urgent" | "high" | "medium" | "low" | "none";
  est: number | null;
  as: PersonKey | null;
  labels: string[];
  cyc: CycleRef;
  /** Created-at day offset. The Gantt chart uses this as the bar start. */
  c: number;
  /** Due date offset. */
  due: number;
  ms?: string;
  desc: string;
};

export const ISSUES: IssueSpec[] = [
  // Engineering: Public API v1
  { k: "e01", team: "ENG", proj: "api", title: "Design versioned REST resource model", st: "Done", pri: "high", est: 5, as: "A", labels: ["API", "Docs"], cyc: "done", c: -30, due: -17, ms: "beta", desc: "Define resource naming, ID formats, error envelope and the /v1 prefix so every endpoint follows one convention." },
  { k: "e02", team: "ENG", proj: "api", title: "Implement cursor pagination for /issues", st: "Done", pri: "medium", est: 3, as: "A", labels: ["API", "Performance"], cyc: "done", c: -28, due: -18, ms: "beta", desc: "Replace offset pagination with opaque cursors. Responses include next_cursor and a stable sort." },
  { k: "e03", team: "ENG", proj: "api", title: "Rate limiting with sliding window per API key", st: "Done", pri: "high", est: 5, as: "O", labels: ["API", "Security"], cyc: "act", c: -9, due: -1, ms: "beta", desc: "Per-key sliding window limits with X-RateLimit headers and a 429 response that includes Retry-After." },
  { k: "e04", team: "ENG", proj: "api", title: "Publish OpenAPI 3.1 spec and Swagger UI", st: "In Review", pri: "high", est: 3, as: "A", labels: ["API", "Docs"], cyc: "act", c: -6, due: 4, ms: "spec", desc: "Generate the spec from the route registry and host an interactive reference at /api/docs." },
  { k: "e05", team: "ENG", proj: "api", title: "Webhook signature verification helper", st: "In Progress", pri: "medium", est: 3, as: "O", labels: ["API", "Security"], cyc: "act", c: -4, due: 6, ms: "spec", desc: "Ship a small helper plus docs for verifying HMAC signatures on incoming webhook deliveries." },
  { k: "e06", team: "ENG", proj: "api", title: "Idempotency keys for POST /issues", st: "Todo", pri: "medium", est: 5, as: "A", labels: ["API"], cyc: "act", c: -2, due: 9, ms: "ga", desc: "Accept an Idempotency-Key header and replay the original response for duplicate requests within 24 hours." },
  { k: "e07", team: "ENG", proj: "api", title: "Add POST /projects/{id}/updates endpoint", st: "Todo", pri: "low", est: 2, as: "O", labels: ["API", "Feature"], cyc: "next", c: -1, due: 12, ms: "ga", desc: "Allow integrations to post Pulse project updates with a health value and markdown body." },
  { k: "e08", team: "ENG", proj: "api", title: "TypeScript SDK generation pipeline", st: "Backlog", pri: "low", est: 8, as: null, labels: ["API", "Tech debt"], cyc: "next", c: 0, due: 20, ms: "ga", desc: "Generate and publish a typed client from the OpenAPI spec on every release." },
  { k: "e09", team: "ENG", proj: "api", title: "Deprecate legacy /v0 export route", st: "Canceled", pri: "low", est: 2, as: "A", labels: ["Tech debt", "API"], cyc: "done", c: -26, due: -20, desc: "Superseded by the new export endpoint. No customers depend on the old route, so we are leaving it as is." },
  // Engineering: Realtime Collaboration
  { k: "e10", team: "ENG", proj: "rtc", title: "Fix cursor jitter when two people edit the same block", st: "In Progress", pri: "urgent", est: 5, as: "S", labels: ["Bug", "Performance"], cyc: "act", c: -7, due: 2, ms: "load", desc: "Remote selections are re-applied on every awareness tick, which makes carets jump under latency." },
  { k: "e11", team: "ENG", proj: "rtc", title: "Offline edit queue merges via Yjs update log", st: "In Progress", pri: "high", est: 8, as: "O", labels: ["Feature"], cyc: "act", c: -12, due: -2, ms: "offline", desc: "Queue local updates while offline and merge them in order on reconnect, including conflict markers for deleted blocks." },
  { k: "e12", team: "ENG", proj: "rtc", title: "Presence avatars in the document header", st: "Done", pri: "medium", est: 2, as: "A", labels: ["Feature", "UX"], cyc: "done", c: -25, due: -15, ms: "presence", desc: "Show up to five avatars with an overflow count and a tooltip that lists everyone viewing the document." },
  { k: "e13", team: "ENG", proj: "rtc", title: "Load test websocket gateway at 500 concurrent editors", st: "Todo", pri: "high", est: 5, as: "S", labels: ["Performance", "Infra"], cyc: "act", c: -3, due: 11, ms: "load", desc: "k6 scenario that opens 500 editor sessions, types for ten minutes and reports p95 sync latency." },
  { k: "e14", team: "ENG", proj: "rtc", title: "Conflict resolution UX for divergent edits", st: "Backlog", pri: "medium", est: 5, as: "M", labels: ["UX", "Feature"], cyc: "next", c: -1, due: 18, desc: "Design how people see and resolve edits that diverged while offline." },
  // Design: Design System 2.0
  { k: "d01", team: "DES", proj: "ds", title: "Define color and spacing design tokens", st: "Done", pri: "high", est: 3, as: "M", labels: ["UX", "Docs"], cyc: "done", c: -10, due: -4, ms: "tokens", desc: "A single token file drives color, spacing, radius and elevation for light and dark themes." },
  { k: "d02", team: "DES", proj: "ds", title: "Document the typography scale in Storybook", st: "Done", pri: "low", est: 2, as: "M", labels: ["Docs", "UX"], cyc: "done", c: -12, due: -6, ms: "tokens", desc: "13px base scale with usage guidance for headings, labels and monospace content." },
  { k: "d03", team: "DES", proj: "ds", title: "Replace the legacy emoji picker", st: "Canceled", pri: "low", est: 2, as: "M", labels: ["Tech debt"], cyc: "done", c: -11, due: -5, desc: "Cancelled. The picker is being replaced as part of the editor rewrite instead." },
  { k: "d04", team: "DES", proj: "ds", title: "Audit components for WCAG 2.2 AA contrast", st: "Done", pri: "medium", est: 5, as: "M", labels: ["UX"], cyc: "act", c: -6, due: -1, ms: "audit", desc: "Check every shared component against AA contrast in both themes and file fixes." },
  { k: "d05", team: "DES", proj: "ds", title: "Rebuild Button and IconButton primitives", st: "In Review", pri: "high", est: 3, as: "M", labels: ["UX", "Feature"], cyc: "act", c: -5, due: 2, ms: "audit", desc: "Token-driven variants, focus ring and loading state with a shared API." },
  { k: "d06", team: "DES", proj: "ds", title: "Dark mode elevation scale", st: "In Progress", pri: "medium", est: 2, as: "A", labels: ["UX", "Polish"], cyc: "act", c: -3, due: 3, ms: "audit", desc: "Define surface layers so popovers, menus and modals separate cleanly on dark backgrounds." },
  { k: "d07", team: "DES", proj: "ds", title: "Command menu visual refresh", st: "Todo", pri: "medium", est: 3, as: "M", labels: ["UX", "Polish"], cyc: "next", c: -1, due: 8, desc: "Tighter rows, grouped results and clearer keyboard hints." },
  { k: "d08", team: "DES", proj: "ds", title: "Publish Storybook documentation site", st: "Backlog", pri: "low", est: 5, as: null, labels: ["Docs"], cyc: "later", c: 0, due: 30, ms: "docs", desc: "Host the component docs and wire them into CI so they stay current." },
  // Cline: Onboarding Revamp
  { k: "o01", team: "CLN", proj: "onb", title: "Interactive welcome checklist", st: "In Progress", pri: "high", est: 5, as: "M", labels: ["UX", "Feature"], cyc: "none", c: -8, due: 5, ms: "welcome", desc: "A dismissible checklist that walks new members through creating a team, a project and their first issue." },
  { k: "o02", team: "CLN", proj: "onb", title: "Sample workspace with demo data", st: "In Review", pri: "medium", est: 3, as: "O", labels: ["Feature", "Docs"], cyc: "none", c: -5, due: 3, ms: "welcome", desc: "Offer a one-click sample workspace so people can explore boards, cycles and Pulse with real-looking data." },
  { k: "o03", team: "CLN", proj: "onb", title: "Invite step with email domain hint", st: "Todo", pri: "medium", est: 2, as: "A", labels: ["UX"], cyc: "none", c: -2, due: 10, ms: "templates", desc: "Suggest teammates from the same email domain during onboarding." },
  { k: "o04", team: "CLN", proj: "onb", title: "Onboarding modal traps focus on mobile Safari", st: "Todo", pri: "urgent", est: 2, as: "M", labels: ["Bug", "UX"], cyc: "none", c: -1, due: 1, ms: "welcome", desc: "On iOS 17 the first-run modal keeps keyboard focus after dismissal and blocks scrolling." },
  { k: "o05", team: "CLN", proj: "onb", title: "Write the Getting started guide", st: "Done", pri: "low", est: 2, as: "M", labels: ["Docs"], cyc: "none", c: -14, due: -7, desc: "Ten-minute walkthrough from sign-in to the first completed issue." },
  { k: "o06", team: "CLN", proj: "onb", title: "Activation funnel dashboard", st: "Backlog", pri: "medium", est: 5, as: null, labels: ["Feature"], cyc: "none", c: -1, due: 28, ms: "activation", desc: "Track sign-up, first project, first issue and first teammate invite as funnel steps." },
  // Platform: Platform Reliability
  { k: "p01", team: "PLT", proj: "rel", title: "Define SLOs for API and sync services", st: "Done", pri: "high", est: 3, as: "S", labels: ["Infra", "Docs"], cyc: "done", c: -28, due: -17, ms: "alerts", desc: "99.9% availability and p95 latency targets with error budget policy." },
  { k: "p02", team: "PLT", proj: "rel", title: "Alert routing and on-call rotation", st: "Done", pri: "high", est: 3, as: "S", labels: ["Infra"], cyc: "done", c: -26, due: -14, ms: "alerts", desc: "Route SEV1 and SEV2 alerts to the on-call engineer with escalation after ten minutes." },
  { k: "p03", team: "PLT", proj: "rel", title: "Build SLO burn-rate dashboards", st: "In Progress", pri: "urgent", est: 5, as: "S", labels: ["Infra", "Performance"], cyc: "act", c: -9, due: -3, ms: "slo", desc: "Multi-window burn-rate panels for the API and sync services with links to runbooks." },
  { k: "p04", team: "PLT", proj: "rel", title: "Postgres connection pool saturation under load", st: "In Progress", pri: "urgent", est: 5, as: "A", labels: ["Bug", "Performance", "Infra"], cyc: "act", c: -5, due: 1, ms: "slo", desc: "Under the load test the pool queues requests and p99 latency climbs. Evaluate PgBouncer in transaction mode." },
  { k: "p05", team: "PLT", proj: "rel", title: "Rotate and scope service credentials", st: "In Review", pri: "high", est: 3, as: "S", labels: ["Security", "Infra"], cyc: "act", c: -4, due: 2, desc: "Move shared credentials to per-service secrets with least-privilege scopes and a 90-day rotation." },
  { k: "p06", team: "PLT", proj: "rel", title: "Add structured request logging with trace IDs", st: "Todo", pri: "medium", est: 3, as: "O", labels: ["Infra", "Tech debt"], cyc: "act", c: -2, due: 7, desc: "Emit JSON logs with a trace ID that is propagated from the web app to the sync server." },
  { k: "p07", team: "PLT", proj: "rel", title: "Quarterly chaos drill: Redis failover", st: "Todo", pri: "medium", est: 3, as: "S", labels: ["Infra"], cyc: "next", c: -1, due: 16, ms: "chaos", desc: "Kill the primary during peak traffic and confirm core writes continue while the cache recovers." },
];

export type CommentSpec = { issue: string; by: PersonKey; hoursAfterCreate: number; body: string };

export const COMMENTS: CommentSpec[] = [
  { issue: "e04", by: "A", hoursAfterCreate: 30, body: "The spec is generated from the route registry. Ready for review. I would like extra eyes on the error schema." },
  { issue: "e04", by: "O", hoursAfterCreate: 52, body: "Looks good overall. Can we add examples for the 429 response and the Retry-After header?" },
  { issue: "e04", by: "A", hoursAfterCreate: 70, body: "Added both and pinned the version header. Moving to review." },
  { issue: "e11", by: "O", hoursAfterCreate: 96, body: "The merge works, but replay gets slow past roughly 5k ops. I need update-log compaction before this can ship." },
  { issue: "e11", by: "S", hoursAfterCreate: 120, body: "I can pair on compaction. The load test will surface this anyway, so let's land it together." },
  { issue: "e10", by: "S", hoursAfterCreate: 20, body: "Repro: two tabs, same block, 120ms RTT. The jitter comes from re-applying remote selection on every awareness tick." },
  { issue: "e10", by: "A", hoursAfterCreate: 26, body: "Throttle to requestAnimationFrame and skip identical positions? That should remove most of it." },
  { issue: "p03", by: "S", hoursAfterCreate: 120, body: "Slipped. The burn-rate panels need the new pool metrics from the connection issue first." },
  { issue: "p03", by: "O", hoursAfterCreate: 140, body: "Understood. I will call out the milestone risk in this week's Pulse update." },
  { issue: "p04", by: "A", hoursAfterCreate: 18, body: "Pool max is 10 across 4 workers. Under the load test we see p99 queueing around 800ms. Proposing PgBouncer in transaction mode." },
  { issue: "d05", by: "M", hoursAfterCreate: 60, body: "Ready for review. Tokens are wired up and the focus ring uses --ring-accent. Please check the loading state." },
  { issue: "o04", by: "M", hoursAfterCreate: 8, body: "Reproduced on iOS Safari 17. Focus stays inside the dialog after close, which blocks page scroll." },
];

export type UpdateSpec = { key: string; project: string; by: PersonKey; health: HealthValue; daysAgo: number; hour: number; body: string };

export const PROJECT_UPDATES: UpdateSpec[] = [
  { key: "api-1", project: "api", by: "A", health: "on_track", daysAgo: 9, hour: 10, body: "## Beta endpoints shipped\n\n- Issues, projects and cycles endpoints are live behind the beta flag\n- Cursor pagination landed and cut list latency by about 40%\n- Next up: rate limiting and the OpenAPI spec\n\nNo blockers." },
  { key: "api-2", project: "api", by: "A", health: "on_track", daysAgo: 2, hour: 15, body: "## Spec in review\n\n- Rate limiting is done and enforced in production\n- OpenAPI 3.1 spec is in review; Swagger UI is ready\n- Webhook signature helper is in progress\n\nOn track for the spec milestone next week." },
  { key: "rtc-1", project: "rtc", by: "O", health: "on_track", daysAgo: 12, hour: 11, body: "## Presence is out\n\nAvatars and live cursors shipped to everyone. Offline merge is the next milestone and the riskiest piece. Starting with the Yjs update log." },
  { key: "rtc-2", project: "rtc", by: "O", health: "at_risk", daysAgo: 1, hour: 9, body: "## At risk: offline merge\n\n- Merge works but replay is slow past ~5k ops\n- Cursor jitter bug found during testing\n- The offline milestone is now overdue by 3 days\n\n**Ask:** pair on update-log compaction this week so the load test can start on time." },
  { key: "ds-1", project: "ds", by: "M", health: "on_track", daysAgo: 3, hour: 13, body: "## Tokens shipped\n\n- Color, spacing and elevation tokens are merged\n- Contrast audit is complete; 14 fixes filed\n- Button primitives are in review\n\nStorybook site starts once the audit fixes land." },
  { key: "rel-1", project: "rel", by: "S", health: "at_risk", daysAgo: 8, hour: 10, body: "## SLO dashboards are tight\n\n- SLOs agreed and alert routing is live\n- Burn-rate dashboards need pool metrics before they are useful\n- Credential rotation is on the critical path for security review" },
  { key: "rel-2", project: "rel", by: "S", health: "off_track", daysAgo: 1, hour: 16, body: "## Off track\n\n- Target date has passed with two milestones still open\n- Pool saturation under load blocks the dashboards\n- Credential rotation is in review\n\n**Revised plan:** dashboards by Friday, chaos drill next cycle. Need a second engineer for the pool investigation." },
  { key: "onb-1", project: "onb", by: "M", health: "at_risk", daysAgo: 5, hour: 12, body: "## First-run flow is behind\n\n- Welcome checklist is in progress\n- Sample workspace is in review\n- A mobile Safari focus bug must be fixed before we can run the activation experiment\n\nWe may slip the welcome milestone by a few days." },
];

export type AnnouncementSpec = { key: string; scope: "workspace" | "team"; team?: string; by: PersonKey; daysAgo: number; pinned: boolean; title: string; body: string };

export const ANNOUNCEMENTS: AnnouncementSpec[] = [
  { key: "ws-welcome", scope: "workspace", by: "O", daysAgo: 4, pinned: true, title: "Welcome to the Cline demo workspace", body: "This workspace is filled with sample teams, projects, cycles and Pulse updates. Explore the board, cycles and Gantt views." },
  { key: "eng-kickoff", scope: "team", team: "ENG", by: "A", daysAgo: 3, pinned: false, title: "Cycle kickoff: ship the OpenAPI spec", body: "This cycle's goal is to publish the OpenAPI spec and close the offline merge work. Standup moves to 10:30." },
  { key: "plt-review", scope: "team", team: "PLT", by: "S", daysAgo: 1, pinned: false, title: "Reliability review on Friday", body: "We will walk through pool saturation findings and the revised dashboard plan at 14:00." },
];

export type DocSpec = { key: string; title: string; icon: string; team: string; project: string | null; by: PersonKey; daysAgo: number; body: string };

export const DOCS: DocSpec[] = [
  {
    key: "rfc-realtime",
    title: "RFC: Realtime Collaboration architecture",
    icon: "🧭",
    team: "ENG",
    project: "rtc",
    by: "O",
    daysAgo: 20,
    body: `# RFC: Realtime Collaboration architecture

Status: Accepted · Owner: Engineering · Reviewers: Platform, Design

## Context
Documents and issue descriptions are edited by several people at once, sometimes offline. We need convergent edits, visible presence and predictable latency.

## Decision
- Use Yjs documents as the single source of truth, persisted as binary snapshots in Postgres.
- A stateless websocket gateway (Hocuspocus) authenticates sessions and fans out updates.
- Awareness (cursors, selections) is ephemeral and never persisted.
- Offline edits are queued locally as Yjs updates and merged on reconnect.

## Alternatives considered
1. Operational transform: rejected, higher server complexity.
2. Last-write-wins per block: rejected, loses edits.

## Risks
- Update log growth: mitigate with periodic compaction.
- Gateway fan-out at 500 editors: validated by the load test milestone.

## Rollout
1. Presence and cursors (done)
2. Offline merge
3. Load test at 500 concurrent editors
`,
  },
  {
    key: "api-spec",
    title: "Public API v1 specification",
    icon: "🔌",
    team: "ENG",
    project: "api",
    by: "A",
    daysAgo: 14,
    body: `# Public API v1 specification

Base URL: /api/v1 · Auth: Bearer token · Format: JSON

## Conventions
- Resource IDs are UUIDs; list endpoints use opaque cursors (next_cursor).
- Errors use { "error": { "code", "message" } } with a stable code.
- Rate limits: 600 requests per minute per key. 429 responses include Retry-After.
- Writes accept an Idempotency-Key header.

## Endpoints
| Method | Path | Purpose |
| --- | --- | --- |
| GET | /issues | List issues with filters and cursor pagination |
| POST | /issues | Create an issue |
| GET | /projects | List projects with health and milestones |
| POST | /projects/{id}/updates | Post a Pulse update |
| GET | /cycles | List cycles for a team |

## Webhooks
Deliveries are signed with HMAC-SHA256. Verify the X-Cline-Signature header against the raw body.

## Versioning
Breaking changes ship as /v2. Additive fields are non-breaking and announced in the changelog.
`,
  },
  {
    key: "q4-roadmap",
    title: "Q4 roadmap",
    icon: "🗺️",
    team: "CLN",
    project: null,
    by: "O",
    daysAgo: 25,
    body: `# Q4 roadmap

## Themes
1. Open the platform: Public API v1, webhooks, SDKs
2. Collaborate in real time: presence, offline merge, scale
3. Make it feel great: Design System 2.0 and the new onboarding
4. Keep it reliable: SLOs, alerting, failure drills

## Milestones
- Beta endpoints (done) → OpenAPI spec → GA launch
- Presence (done) → Offline merge → 500-editor load test
- Tokens (done) → Component audit → Docs site
- Alerting baseline (done) → SLO dashboards → Chaos drills

## Risks
- Reliability work is behind target and blocks the load test.
- Onboarding experiments depend on the mobile focus fix.

## Success metrics
- p95 sync latency under 300ms at 500 editors
- Median time to first shipped issue under 10 minutes
- 99.9% monthly availability for API and sync
`,
  },
  {
    key: "eng-onboarding",
    title: "Engineering onboarding guide",
    icon: "👋",
    team: "ENG",
    project: null,
    by: "A",
    daysAgo: 30,
    body: `# Engineering onboarding guide

Welcome! This guide gets you from laptop to first merged change in a day.

## Day one
1. Clone the monorepo and run pnpm install.
2. Copy .env.example to .env and start Postgres and Redis with docker compose up.
3. Run pnpm db:migrate and pnpm db:seed:demo for sample data.
4. Start the app with pnpm dev and sign in.

## How we work
- Work is planned in two-week cycles. Pick issues from the active cycle.
- Every change goes through a pull request with at least one review.
- Typecheck before you push: pnpm typecheck.

## Where things live
- apps/web: the Next.js application
- packages/db: schema, migrations and queries
- packages/mcp: the MCP server for AI clients

## Getting help
Ask in #eng-help or request a pairing session from your onboarding buddy.
`,
  },
  {
    key: "ds-principles",
    title: "Design System 2.0: principles and tokens",
    icon: "🎨",
    team: "DES",
    project: "ds",
    by: "M",
    daysAgo: 10,
    body: `# Design System 2.0: principles and tokens

## Principles
- Quiet by default. Content leads, chrome recedes.
- Dense but legible. 13px base type with generous hit targets.
- Dark first. Every component is designed in dark and verified in light.
- Accessible. WCAG 2.2 AA is the floor.

## Tokens
- Color: neutral ramp with one indigo accent (#5e6ad2)
- Spacing: 4px base grid (4, 8, 12, 16, 24, 32)
- Radius: 4 for controls, 6 for cards, 8 for overlays
- Elevation: 3 dark surface layers plus 1px borders

## Components in scope
Button, IconButton, Input, Select, Menu, Dialog, Tooltip, Badge, Avatar.

## Next
Finish the contrast audit, ship the primitives and publish the Storybook site.
`,
  },
  {
    key: "pool-runbook",
    title: "Runbook: Postgres pool saturation",
    icon: "🛡️",
    team: "PLT",
    project: "rel",
    by: "S",
    daysAgo: 5,
    body: `# Runbook: Postgres pool saturation

Severity: SEV2 · Owner: Platform on-call

## Symptoms
- p99 latency above 800ms on /issues and /projects
- pg_stat_activity shows many connections in the idle in transaction state
- App logs show "timeout acquiring connection"

## Immediate actions
1. Check the dashboard "DB pool" for saturation and queue depth.
2. Identify long transactions: select pid, now() - xact_start from pg_stat_activity order by 2 desc.
3. Scale web workers down by one if connections are exhausted.
4. Page the owning team if one query dominates.

## Follow-ups
- Evaluate PgBouncer in transaction mode (tracked in the pool saturation issue)
- Add pool metrics to the SLO dashboards

## Escalation
Page the Platform lead after 15 minutes without improvement.
`,
  },
];
