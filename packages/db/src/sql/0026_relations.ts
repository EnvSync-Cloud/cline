/** Shared dismissals for related-item suggestions. One row hides a neighbor for everyone on that source. */
export const migration0026 = `
CREATE TABLE IF NOT EXISTS relation_dismissals (
  source_type text NOT NULL CHECK (source_type IN ('doc', 'issue')),
  source_id uuid NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('doc', 'issue', 'project', 'release')),
  target_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_type, source_id, target_type, target_id)
);
`;
