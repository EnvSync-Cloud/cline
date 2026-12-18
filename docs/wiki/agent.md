# Agent

## Purpose

Ask is a per-user thread stored on the server. On an issue, document, release, or roadmap it reopens that context thread. Writes are proposals. A person confirms them from the inbox. The model does not complete, cancel, or reassign.

## Owns

- `packages/db/src/schema/agent-threads.ts` — `agent_threads`, `agent_messages`, `agent_approvals`
- `packages/db/src/queries/agent-threads.ts` — thread and message reads and writes
- `packages/db/src/queries/agent-approvals.ts` — `isForbiddenAgentTool`, approval rows
- `packages/db/src/sql/0031_agent_threads.ts`
- `apps/web/src/app/api/agent/chat/route.ts` — appends the user message, then completes
- `apps/web/src/app/api/agent/threads/route.ts` — list and create
- `apps/web/src/lib/agent/complete.ts` — tool list, including `propose_*`
- `apps/web/src/lib/agent/chat.ts` — streaming completion and `search_knowledge`
- `apps/web/src/lib/actions/agent.ts` — `decideAgentApprovalAction`
- `apps/web/src/components/agent/agent-home.tsx` — home thread list
- `apps/web/src/components/agent/object-ask.tsx` — Ask button on an object
- `apps/web/src/components/inbox/inbox-view.tsx` — Confirm / Reject card

## Contracts

- `context_kind` is empty, `issue`, `doc`, `release`, or `roadmap`.
- The chat route stores the latest user message before it checks that an agent provider exists. No provider returns 409 and still keeps the question.
- A duplicate append is skipped when the last stored message has the same role, content, and error.
- `isForbiddenAgentTool` matches `complete`, `cancel`, `reassign`, `unassign`, `assign_issue`, `set_state`, `transition`, and `update_issue`. `propose_link_pr` is allowed.
- Propose tools are `propose_link_pr`, `propose_add_to_release`, `propose_github_reply`, and `propose_publish_notes`. They insert an `agent_approvals` row and an inbox card. `complete.ts` omits them when the caller passes `writes: false` (GitHub `/ask` uses that path on the server side; see `docs/wiki/github.md`).
- Confirm applies the action, then marks the approval approved. Reject only sets the status to rejected.
- Apply map: `link_pr` upserts an external link of kind `pr`; `add_release` adds the issue to the release; `github_reply` posts a GitHub comment with the workspace token; `publish_notes` calls `publishReleaseNotes`.
- The first visit imports `localStorage` key `cline.agent.threads.<userId>` only when the server list is empty, then removes the key.
- `search_knowledge` calls `searchKnowledge`. On throw, the tool says the index is unavailable and does not run keyword search.
- Playbook bodies are included when the user message matches "Triage this issue", "Draft the release notes", or "Find related docs", or when a context object is set. Otherwise the prompt gets titles only.
- The provider is the one saved on the signed-in user (the in-app picker). There is no hardcoded vendor.

## Change recipes

Add a proposal:

1. Add the action to the check constraint and the `AgentApprovalAction` union via a new migration (`docs/wiki/database.md`) and `packages/db/src/schema/agent-threads.ts`.
2. Add the tool in `apps/web/src/lib/agent/complete.ts`, still behind the `propose_` prefix so read-only callers drop it.
3. Handle Confirm in `decideAgentApprovalAction` in `apps/web/src/lib/actions/agent.ts` before the status flip.
4. Render the card from `apps/web/src/components/inbox/inbox-view.tsx` when `payload.approvalId` is set.

Add context the Ask panel can open:

1. Allow the kind in `packages/db/src/sql/0031_agent_threads.ts`'s successor migration (the check constraint).
2. Pass `contextKind` and `contextId` from the object page into `apps/web/src/components/agent/object-ask.tsx`.

## Verify

`pnpm --filter web typecheck` after rebuilding `@cline/db` if a query type changed.

Open an issue, choose Ask, and send a message with no provider saved: the thread still lists the question. The demo seed leaves a pending "add to release" card in the inbox.

## Do not

- Give the model a tool that completes, cancels, or reassigns.
- Apply an approval on Reject, or apply it after the status is already approved.
- Fall back to ParadeDB inside `apps/web/src/lib/agent/chat.ts` when `searchKnowledge` throws.
- Hardcode an agent vendor. The picker already has the xAI preset.
