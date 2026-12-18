/** Private roadmap columns, public summary fields, and saved views. */
export const migration0030 = `
ALTER TABLE projects ADD COLUMN IF NOT EXISTS public_summary text NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS roadmap_quarter text NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS roadmap_bucket text NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS roadmap_column text NOT NULL DEFAULT '';

ALTER TABLE initiatives ADD COLUMN IF NOT EXISTS public_summary text NOT NULL DEFAULT '';
ALTER TABLE initiatives ADD COLUMN IF NOT EXISTS roadmap_quarter text NOT NULL DEFAULT '';
ALTER TABLE initiatives ADD COLUMN IF NOT EXISTS roadmap_bucket text NOT NULL DEFAULT '';
ALTER TABLE initiatives ADD COLUMN IF NOT EXISTS roadmap_column text NOT NULL DEFAULT '';

ALTER TABLE issues ADD COLUMN IF NOT EXISTS public_summary text NOT NULL DEFAULT '';
ALTER TABLE issues ADD COLUMN IF NOT EXISTS roadmap_quarter text NOT NULL DEFAULT '';
ALTER TABLE issues ADD COLUMN IF NOT EXISTS roadmap_bucket text NOT NULL DEFAULT '';
ALTER TABLE issues ADD COLUMN IF NOT EXISTS roadmap_column text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS roadmap_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  layout text NOT NULL DEFAULT 'columns' CHECK (layout IN ('timeline', 'columns', 'list')),
  team_id uuid,
  project_id uuid,
  initiative_id uuid,
  label_id uuid,
  published boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS roadmap_views_one_published ON roadmap_views (published) WHERE published;
`;
