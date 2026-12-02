export const migration0006 = `
ALTER TABLE issues ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';

UPDATE issues
SET description = docs.plain_text
FROM docs
WHERE issues.description_doc_id = docs.id
  AND issues.description = ''
  AND docs.plain_text <> '';

CREATE TABLE IF NOT EXISTS issue_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS issue_comments_issue_idx ON issue_comments (issue_id, created_at);
`;
