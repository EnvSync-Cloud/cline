/** Release publish gate, pull-request waivers, and the public changelog snapshot. */
export const migration0027 = `
ALTER TABLE releases ADD COLUMN IF NOT EXISTS gate_ready boolean NOT NULL DEFAULT false;
ALTER TABLE releases ADD COLUMN IF NOT EXISTS published_at timestamptz;
ALTER TABLE releases ADD COLUMN IF NOT EXISTS published_notes text NOT NULL DEFAULT '';
ALTER TABLE releases ADD COLUMN IF NOT EXISTS published_by uuid REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE release_issues ADD COLUMN IF NOT EXISTS waived boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS release_pr_waivers (
  release_id uuid NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
  external_link_id uuid NOT NULL REFERENCES external_links(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (release_id, external_link_id)
);
`;
