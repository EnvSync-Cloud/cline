# Cline — UI & Docs Polish Specification

This specification extends `PLAN.md` for a focused UI/UX and Docs reliability pass. All `PLAN.md` non-goals remain binding (single-org / zero `tenant_id`, no public signup, no ClickUp custom view builder, no Cloudflare Workers, Docker Compose deployment). Keep the existing Postgres schema, fractional ordering, OIDC auth, webhooks, R2 uploads, Upstash Redis cache/pub-sub, and MCP server intact.

---

## P0 — Shell, Typography, Primitives & Linear/Circle Board Chrome

### 1. Fonts, Tokens & Official Primitives (`packages/ui`, `apps/web`)
- Install `lucide-react` and load **Inter** (or **Geist**) via `next/font/google` in `apps/web/src/app/layout.tsx`.
- Port Circle's (`ln-dev7/circle`) dense dark-mode visual system into `packages/ui/src/tokens.css`: true neutral layered surfaces, 1px low-contrast borders, crisp hover/selection fills, and tight spacing/radius scale.
- Add real shadcn/Radix primitives to `@cline/ui` (`Sheet`, `Command`, `DropdownMenu`, `Popover`, `Avatar`, `Tooltip`, `Badge`, `Select`, `ScrollArea`, `Separator`) so the app stops relying on native `<select>` elements and `window.prompt()`.

### 2. Circle-Style Sidebar (`apps/web/src/components/shell/app-shell.tsx`)
- Replace the text-only sidebar with a Circle-inspired navigation shell:
  - Crisp `lucide-react` icons on every nav item.
  - Collapsible Team / Project sections with issue counts.
  - Bottom user menu with Avatar + `name || email` + sign-out popover.
  - Remove the cramped/overlapping bottom shortcut footer and move keyboard shortcuts into a `?` cheatsheet dialog.
- Do **not** import Circle's mock data, mock LexoRank, mock auth, or editor.

### 3. Kanban Board Cards, Headers & Filters (`apps/web/src/components/kanban/board.tsx`)
- Keep the existing `@dnd-kit` / Dice-style Kanban board mechanics and Postgres fractional-index persistence.
- Restyle Kanban cards after Circle/Linear:
  - Compact layout with issue identifier (`CLN-1`), crisp title, priority icon, assignee avatar, compact colored label dots/chips, cycle badge, and subtle hover quick-actions.
  - Selected card gets a clear background fill + left accent border/ring.
  - Full-card drag overlay (not a title-only pill).
  - Column headers with status icon, issue count badge, and `+` quick-add button.
- Replace native `<select>` filter dropdowns with compact popover/command filter pills.

---

## P1 — Issue Drawer, Command Palette & Keyboard UX

### 4. Issue Detail Drawer
- Use the shadcn `Sheet` right-drawer and rebuild `IssueForm` with Linear/Circle inline property rows (icon + label + inline popover picker for Status, Priority, Assignee, Cycle, Labels, Project, Team).
- Render an editable title and the BlockSuite description editor cleanly in the main body of the drawer.

### 5. Command Palette (`Cmd+K`)
- Keep `cmdk`, restyle to match Linear/Circle: section headings, `lucide-react` icons, issue keys (`CLN-1`), `kbd` shortcut chips, and live ParadeDB search across both issues and docs.

### 6. Keyboard Navigation
- Keep existing shortcuts (`c`, `j/k`, `s`, `1–4`, `Cmd+K`).
- Add `Enter` to open the selected issue drawer, `Escape` to close modals/drawers, a visible selected-card ring, a `?` shortcut cheatsheet modal, and column-aware `j/k` navigation (instead of a flat list).

---

## P2 — Docs Reliability & Notion/Confluence-Grade UX

### 7. Fix Intermittent Text-Not-Loading Race (`apps/web/src/components/editor/blocksuite-editor.tsx`, `apps/web/src/components/docs/doc-canvas.tsx`)
- **Root cause to fix**: Currently `mount(doc)` and `initPage()` run *before* Hocuspocus `onSynced` fires, creating an empty local root and hiding the preview; when the CRDT snapshot arrives later, `onSynced` is a no-op because `mounted` is already true. `initialText` in `useEffect` deps also triggers remount races.
- **Required fix**:
  - Do **not** call `initPage()` or append `affine-editor-container` until Hocuspocus `onSynced` fires (with a bounded timeout fallback).
  - Seed from `initialText` **only** if the synced `Y.Doc` still has no root.
  - Never hide the plain-text preview until the editor has mounted with a real root (or the doc is confirmed empty).
  - Remove `initialText` from the `useEffect` dependency array (depend only on `docId` / `readOnly`).
  - If sync is unreachable, keep the preview visible and show a clean reconnecting/offline banner instead of a blank canvas.

### 8. Fix Slash Commands (`/`) & `@` Mentions (`apps/web/src/components/editor/blocksuite-editor.tsx`, `apps/web/src/app/globals.css`)
- **Root cause to fix**: `globals.css` overrides `.affine-page-viewport` with `display: block; height: auto !important`, breaking BlockSuite's flex viewport and Popper popover positioning; mount race leaves no active range so `/` bails out.
- **Required fix**:
  - Remove the `.affine-page-viewport` `display: block; height: auto !important` override.
  - Load full `@toeverything/theme` / Affine CSS tokens (including `--affine-z-index-popover` and overlay/surface colors matched to our dark shadcn palette).
  - Verify typing `/` in an active paragraph opens `AffineSlashMenuWidget` (headings, lists, code block, callout, divider, image/attachment) positioned cleanly next to the caret.
  - Wire `@` to BlockSuite's built-in linked-doc / mention widget using the workspace mentions list (people, docs, issues) and remove the awkward external `@ Mention` button.

### 9. Fix Bugged Author / Review Panel (`apps/web/src/components/docs/doc-review.tsx`, `packages/db/src/queries/comments.ts`, `apps/web/src/app/(app)/docs/[id]/page.tsx`)
- **Root cause to fix**: Clicking **Selected** blurs the editor before reading `document.activeElement`, falling back to the first block or `""`; comments show raw block UUIDs instead of block text; nullable `users.name` renders as "Someone"; permanent sticky `w-80` rail crowds the canvas.
- **Required fix**:
  - Track the last active BlockSuite block selection (`blockId` + quoted text excerpt) via editor selection events rather than reading `activeElement` on button click.
  - Display author as `user.name || user.email` with an `Avatar` component (never "Someone" when email is known).
  - Render the quoted block text excerpt on each comment thread instead of a raw monospace UUID.
  - Replace the always-open sticky right rail with a clean top-bar **Comments** toggle + slide-over panel and a hover/gutter comment trigger on blocks.

### 10. Rebuild Folder / File Layout (`apps/web/src/components/docs/doc-tree.tsx`, `apps/web/src/app/(app)/docs/layout.tsx`, `apps/web/src/app/(app)/docs/page.tsx`)
- **Root cause to fix**: Permanent "New page / New folder / New subpage" buttons under every node, isolated per-list `DndContext` preventing cross-folder drags, `/docs?folder=:id` breaking `usePathname()` active highlight and landing on "Pick a page", hidden drag handles, no chevrons, `window.prompt()` creation, and 3 simultaneous sidebars.
- **Required fix**:
  - On `/docs` routes, collapse the outer app sidebar to a compact icon rail so the Docs tree is the sole wide sidebar.
  - Rebuild `doc-tree.tsx` like Notion/Confluence: expand/collapse chevrons, indent guides, distinct folder vs. page Lucide icons, hover-only `+` and `•••` menus, `group-hover` drag handles, inline rename/create (no `window.prompt`), and quick tree filter/search.
  - Use a **single shared `DndContext`** so pages can be dragged into/out of folders as well as reordered.
  - Clicking a folder expands it (and/or shows a clean folder index view) with proper active highlighting via `useSearchParams()`.
  - Replace the bare "Pick a page" empty state with a clean **Recently edited** list + **New page** button.
  - Add top-bar breadcrumbs, emoji/title header, and compact Share/Publish/Comments controls.

---

## Execution & Verification Rules
1. Work through P0 → P1 → P2 in order, making clean, focused commits per milestone on `main`.
2. Run typechecks and `pnpm build` (or workspace build) after each milestone to ensure zero TypeScript or Next.js build errors.
3. Verify the running app visually if needed, and ensure Docker Postgres/Redis and existing Phase 1–3 APIs keep passing.
4. Do not add out-of-spec features or violate `PLAN.md` non-goals.
