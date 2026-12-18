/** Server-side agent threads, confirmation cards, and the GitHub /ask switch. */
export const migration0031 = `
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS github_ask_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS github_ask_user_id uuid REFERENCES users (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS agent_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New chat',
  context_kind text NOT NULL DEFAULT '',
  context_id text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_threads_context_kind_check CHECK (context_kind IN ('', 'issue', 'doc', 'release', 'roadmap'))
);

CREATE INDEX IF NOT EXISTS agent_threads_user_updated_idx ON agent_threads (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS agent_threads_context_idx ON agent_threads (user_id, context_kind, context_id);

CREATE TABLE IF NOT EXISTS agent_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES agent_threads (id) ON DELETE CASCADE,
  role text NOT NULL,
  content text NOT NULL DEFAULT '',
  tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_messages_role_check CHECK (role IN ('user', 'assistant'))
);

CREATE INDEX IF NOT EXISTS agent_messages_thread_idx ON agent_messages (thread_id, created_at);

CREATE TABLE IF NOT EXISTS agent_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  thread_id uuid REFERENCES agent_threads (id) ON DELETE SET NULL,
  action text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT agent_approvals_action_check CHECK (action IN ('link_pr', 'add_release', 'github_reply', 'publish_notes')),
  CONSTRAINT agent_approvals_status_check CHECK (status IN ('pending', 'approved', 'rejected'))
);

CREATE INDEX IF NOT EXISTS agent_approvals_user_idx ON agent_approvals (user_id, created_at DESC);

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (
  type IN (
    'mention', 'assignment', 'status_change', 'comment', 'project_update', 'announcement',
    'due_date', 'pr_review', 'branch_linked', 'pr_linked', 'team_update', 'webhook_event',
    'release_ready', 'agent_approval'
  )
);
`;
