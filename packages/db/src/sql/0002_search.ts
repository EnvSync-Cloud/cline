/** ParadeDB BM25 index only. `effective_doc_role` lives in 0032 so a missing extension cannot drop it. */
export const migration0002 = `
CREATE EXTENSION IF NOT EXISTS pg_search;

CREATE INDEX IF NOT EXISTS docs_search_idx ON docs
USING bm25 (id, title, plain_text)
WITH (key_field = 'id');
`;
