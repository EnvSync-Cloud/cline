# Search

## Purpose

Two indexes, with different jobs. ParadeDB BM25 answers keyword search inside Postgres. Pinecone answers semantic search when an admin has configured it. Catalog search (projects, initiatives, releases, members) is keyword search and stays on ParadeDB.

## Owns

- `packages/db/src/queries/search.ts` — `searchWorkspace` for documents and issues
- `packages/db/src/queries/catalog.ts` — project, initiative, release, and member hits
- `packages/integrations/src/knowledge/run.ts` — `searchKnowledge` and the local index runner
- `packages/integrations/src/knowledge/pinecone.ts` — Pinecone client
- `apps/web/src/lib/relations.ts` — suggestion fallback
- `apps/web/src/lib/actions/catalog.ts` — catalog action used by the command palette
- `apps/web/src/lib/actions/knowledge.ts` — settings and reindex actions
- `apps/web/src/app/(app)/settings/features/knowledge/page.tsx` — where the host, model, and key are saved
- `packages/integrations/src/index-local.ts` — `pnpm index:local`

## Contracts

- `searchWorkspace` hits are `doc` or `issue`. Catalog kinds are separate.
- An empty BM25 result is the answer. Do not fall through to `ILIKE`.
- `searchKnowledge` throws when the Pinecone host, key, embedding model, or embedding user is missing. It reads the `workspace` namespace, then drops documents the user cannot open.
- An empty Pinecone result stays empty.
- Keyword fallback runs only when `searchKnowledge` throws. `apps/web/src/lib/relations.ts` does this for relation suggestions and similar issues. The agent tool and GitHub `/ask` report the index as unavailable and do not keyword-fall-back.
- Suggestion keyword text is the first line of at least 12 characters, capped at 120. The semantic call still sees the longer clip.

## Change recipes

Change keyword ranking or filters:

1. Edit `packages/db/src/queries/search.ts`.
2. Keep permission filters in the same query.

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
