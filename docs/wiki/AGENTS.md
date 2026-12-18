# Wiki schema

This folder is the LLM wiki for the Cline repo. The code is the source of truth. These pages are the layer an agent reads and updates so the next session does not re-derive a feature from the tree.

The root `AGENTS.md` is the repo guide. This file is the schema for `docs/wiki/` only.

## Page shape

Every area page uses these headings, in this order:

- Purpose
- Owns
- Contracts
- Change recipes
- Verify
- Do not

`Owns` lists repo paths. A path in backticks must exist. `Change recipes` name files and the order to edit them. Do not paste function bodies. `index.md` is the catalog. `log.md` is append-only. `invariants.md` holds rules that apply across areas.

## Ingest

When behavior changes:

1. Update the area page's Owns list, contracts, or recipe.
2. Append one line to `docs/wiki/log.md`: date, page, what changed.
3. Run `node scripts/lint-wiki.mjs`.

A new area gets a page plus a row in `docs/wiki/index.md`. Do not add a plan file at the repo root.

## Query

Read `docs/wiki/index.md`, then one area page. Answer from those pages. Open a source file when the page names it, or when a path or contract on the page is wrong. File a new page only when the answer is worth keeping for the next session.

## Lint

`node scripts/lint-wiki.mjs` checks backtick paths in this folder that start with `apps/`, `packages/`, `services/`, `docs/`, or `tests/`. It does not check prose, commands, or URLs.
