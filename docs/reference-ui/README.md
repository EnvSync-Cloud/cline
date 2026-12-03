# Reference UI

Screenshots used for the dark Linear parity pass (MEO-60). All captures are 1440×900 at 2× DPR, dark color scheme.

## `linear/` — target (public linear.app, captured 2026-12-03)

| File | What it shows |
| --- | --- |
| `homepage.png` | linear.app hero with the product frame below the fold. |
| `app-frame.png` | Product frame: sidebar (workspace block, personal items, Workspace / Favorites sections) next to an inset, bordered main panel. |
| `app-sidebar.png` | Crop of the Linear sidebar: 28–30px rows, 12px muted section labels, workspace name + chevron with search / compose on the right and no divider under the brand block. |

## `cline-before/` — Cline baseline before the polish pass

`inbox`, `my-issues`, `board`, `gantt`, `cycles`, `projects`, `docs`, `analytics`, `agent`, `settings`, plus `sidebar.png` (sidebar element crop).

Known gaps visible in the baseline:

- Sidebar rows above **Your teams** (Pulse → Cycles) are squeezed to ~20px because the scrolling `<nav>` lets flex children shrink, while team rows keep 28px. The brand block also sits under a hard divider, so the top of the sidebar looks cramped next to the Teams section.
- Fixed 240px sidebar with no resize handle.
- Settings switches in the off state render a white knob with no visible track on the dark surface.

## `cline-after/` — after the polish pass

Same routes, captured with `node tests/e2e/support/capture-ui.mjs docs/reference-ui/cline-after`.

## Re-capturing

```bash
# Needs the dev server on :3000 and the local Postgres; inserts one short-lived
# `sessions` row tagged "Playwright E2E" and deletes it when done.
node tests/e2e/support/capture-ui.mjs docs/reference-ui/cline-before
```
