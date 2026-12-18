/** Document properties rail and saved related links. */
export const migration0024 = `
ALTER TABLE docs ADD COLUMN IF NOT EXISTS properties jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS doc_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id uuid NOT NULL REFERENCES docs(id) ON DELETE CASCADE,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT doc_links_target_type_check CHECK (target_type IN ('doc', 'issue', 'project', 'release'))
);

CREATE UNIQUE INDEX IF NOT EXISTS doc_links_unique ON doc_links (doc_id, target_type, target_id);
CREATE INDEX IF NOT EXISTS doc_links_target_idx ON doc_links (target_type, target_id);
`;
