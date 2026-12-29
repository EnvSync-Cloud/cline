# Search

## Purpose

Two indexes, with different jobs. ParadeDB BM25 answers keyword search inside Postgres. Pinecone answers semantic search when an admin has configured it. Catalog search (projects, initiatives, releases, members) is keyword search and stays on ParadeDB.

## Owns

- `packages/db/src/queries/search.ts` — `searchWorkspace` for documents and issues
- `packages/db/src/queries/search-match.ts` — rank, title prefix, key plan, snippet, issue visibility spec
- `packages/db/src/queries/search-sql.ts` — BM25, prefix, and ParadeDB-unavailable statements
- `packages/db/src/queries/catalog.ts` — project, initiative, release, and member hits
- `apps/web/src/lib/palette-search.ts` — command palette groups, filters, and result routes
- `apps/web/src/components/shortcuts/command-menu.tsx` — Cmd+K / Ctrl+K palette
- `packages/integrations/src/knowledge/run.ts` — `searchKnowledge` and the local index runner
- `packages/integrations/src/knowledge/pinecone.ts` — Pinecone client
- `apps/web/src/lib/relations.ts` — suggestion fallback
- `apps/web/src/lib/actions/catalog.ts` — catalog action used by the command palette
- `apps/web/src/lib/actions/knowledge.ts` — settings and reindex actions
- `apps/web/src/app/(app)/settings/features/knowledge/page.tsx` — where the host, model, and key are saved
- `packages/integrations/src/index-local.ts` — `pnpm index:local`

## Contracts

- `searchWorkspace` hits are `doc` or `issue`. Catalog kinds are separate.
- An empty BM25 result is the answer for body text. Do not fall through to `ILIKE` on `plain_text`, issue descriptions, or comments.
- Title prefix and folder-name prefix run in their own statement beside BM25. A title that starts with the query matches even when BM25 tokenizes the tail differently (`PRD 3` finds `PRD 32`). That prefix statement is not a body scan.
- Issue keys are not BM25 fields. Key lookup (team key + number, key prefix, or a bare issue number) is a separate predicate in the same permission filter. It is not a body `ILIKE`.
- Body `ILIKE` runs only when the BM25 statement throws because ParadeDB is missing. The permission predicate stays in that statement.
- Docs are visible only when `effective_doc_role(doc, user)` is not null, in the same statement as the match. The function is created by `packages/db/src/sql/0032_effective_doc_role.ts`, not by the ParadeDB migration, so title, folder, and body search still apply it when `pg_search` is missing.
- The role matches the document page. A direct or ancestor document grant wins. A restricted document is hidden. Folder grants then walk from that document's own folder toward the root. A restricted folder hides the document. Otherwise the role is editor. Admins are owners.
- Issue lexical search orders an exact key and a bare number first, then a key prefix, then a title prefix, before the row limit. A key prefix is not dropped because title matches filled the limit.
- A bare issue number, or an exact key whose number is above 2147483647, is not sent as an integer predicate. Title prefix still runs.
- Title prefix matching collapses tabs and newlines inside the title before the comparison.
- Issues the viewer cannot see are dropped in SQL. Trashed issues are out. Admins see every other issue. Members see unteamed issues and issues on teams `listTeamsForUser` returns: public, direct membership, or restricted when they belong to the parent team. Archived teams are hidden from members. `canViewIssue` in `packages/db/src/queries/search-match.ts` is the spec for that SQL.
- Issue hits include key, status, and priority. Doc hits include the folder path (folder plus up to two parents) and `updatedAt`.
- The cache key is `search:v2:<user id>:<query>`. Do not share it across users.
- The command palette and `/search` open an issue at `/issues/<key>` (uuid when there is no key). Doc hits open `/docs/<id>`.
- `searchKnowledge` throws when the Pinecone host, key, embedding model, or embedding user is missing. It reads the `workspace` namespace, then drops documents the user cannot open.
- An empty Pinecone result stays empty.
- Keyword fallback runs only when `searchKnowledge` throws. `apps/web/src/lib/relations.ts` does this for relation suggestions and similar issues. The agent tool and GitHub `/ask` report the index as unavailable and do not keyword-fall-back.
- Suggestion keyword text is the first line of at least 12 characters, capped at 120. The semantic call still sees the longer clip.

## Change recipes

Change keyword ranking or filters:

1. Edit `packages/db/src/queries/search-match.ts` for rank, prefix, and `canViewIssue`.
2. Edit `packages/db/src/queries/search-sql.ts` so the SQL states the same rule.
3. Keep permission filters in the same statement as the match, including the ParadeDB-unavailable path.
4. Change `effective_doc_role` in a new migration after `packages/db/src/sql/0032_effective_doc_role.ts`. Do not put that function back in `packages/db/src/sql/0002_search.ts`.

Change semantic search:

1. Edit `packages/integrations/src/knowledge/run.ts`.
2. Leave the throw-when-unconfigured behavior. Callers depend on it to decide whether to fall back.
3. Rebuild `@cline/integrations` before the web or sync process sees the change.

Add a suggestion surface:

1. Call `suggestRelations` or `similarIssues` from `apps/web/src/lib/relations.ts`.
2. Do not call Pinecone from the new UI directly.

## Verify

`pnpm test:unit` covers `packages/integrations/src/knowledge/text.test.ts` and `packages/integrations/src/knowledge/embed.test.ts`.

With no Pinecone key, suggestions still return keyword hits. With a key, an empty semantic result stays empty.

## Do not

- Call Pinecone when the knowledge settings are empty.
- Add Meilisearch, Typesense, or Orama beside ParadeDB.
- Treat a thrown `searchKnowledge` inside `apps/web/src/lib/agent/chat.ts` or `packages/integrations/src/github-ask.ts` as a cue to run BM25.
- Treat an empty BM25 result as a cue to `ILIKE` issue descriptions, comments, or doc plain text.
- Filter doc roles or team visibility after the query returns.
- Define `effective_doc_role` inside `packages/db/src/sql/0002_search.ts`.
