export const migration0005 = `
ALTER TABLE issues ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'none';

DO $$
BEGIN
  EXECUTE 'CREATE INDEX IF NOT EXISTS issues_search_idx ON issues USING bm25 (id, title) WITH (key_field = ''id'')';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'issues bm25 index skipped';
END $$;
`;
