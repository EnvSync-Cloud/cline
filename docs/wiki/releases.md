# Releases

## Purpose

A release collects issues and the pull requests linked to those issues. The page computes a gate. Publishing snapshots the notes onto the public changelog. Creating a Git tag on GitHub is a separate admin action.

## Owns

- `packages/db/src/queries/release-gate.ts` — `getReleaseGate`, `publishReleaseNotes`, version check
- `packages/db/src/queries/release-notes.ts` — draft notes grouped from labels
- `packages/db/src/queries/releases.ts` — release records and issue membership
- `packages/db/src/schema/releases.ts` — `unreleased`, `released`, `archived`
- `apps/web/src/components/releases/release-editor.tsx` — gate UI, notes, publish
- `apps/web/src/app/changelog/page.tsx` and `apps/web/src/app/changelog/[version]/page.tsx` — logged-out changelog
- `packages/db/src/sql/0027_release_gate.ts` and `packages/db/src/sql/0028_release_ready.ts`

## Contracts

- `getReleaseGate` is ready only when every attached issue is Done or waived, and every tracked pull request is merged or waived.
- An open pull request blocks. A closed pull request that is not merged still blocks. A merged pull request does not.
- Done and canceled issues do not block. An empty release stays blocked.
- The gate is computed on read. The seed and the editors do not store a `gate_ready` flag.
- The first time the gate flips from false to true, the release creator gets one inbox item of type `release_ready`.
- Draft notes use Added / Fixed / Changed sections derived from labels.
- `publishReleaseNotes` copies the notes into the published snapshot. The version must match `/^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/` in `packages/db/src/queries/release-gate.ts`. A version is not unique until the release is published.
- Changelog HTML drops `javascript:` links and hrefs that are not `http`, `https`, or relative.
- Issue membership is `release_issues` plus `issues.release_id`.

## Change recipes

Change what blocks publish:

1. Edit the pure gate helper used by `getReleaseGate` in `packages/db/src/queries/release-gate.ts`.
2. Keep the UI on `apps/web/src/components/releases/release-editor.tsx` reading that result. Do not store a parallel boolean.

Change the public page:

1. Edit `apps/web/src/app/changelog/page.tsx` or `apps/web/src/app/changelog/[version]/page.tsx`.
2. Keep both routes available without a session.

## Verify

`pnpm test:unit` includes `packages/db/src/queries/release-notes.test.ts`.

Open a release: 1.4 in the demo seed is blocked by an open pull request, 1.5 is ready, 1.3 is on `/changelog`.

## Do not

- Mark the gate ready by writing a column from the seed or the editor.
- Publish by pushing a Git tag. Tag creation stays the admin button.
- Require a login for `/changelog`.
