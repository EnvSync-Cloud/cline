export const migration0009 = `
ALTER TABLE users ADD COLUMN IF NOT EXISTS timezone text;

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name_mode text NOT NULL DEFAULT 'full' CHECK (display_name_mode IN ('full', 'first')),
  first_day_of_week smallint NOT NULL DEFAULT 1 CHECK (first_day_of_week IN (0, 1, 6)),
  default_home_view text NOT NULL DEFAULT 'my_issues' CHECK (default_home_view IN ('my_issues', 'inbox', 'active_team', 'projects', 'docs', 'pulse')),
  convert_emoticons boolean NOT NULL DEFAULT true,
  comment_send_key text NOT NULL DEFAULT 'cmd_enter' CHECK (comment_send_key IN ('enter', 'shift_enter', 'cmd_enter')),
  font_size text NOT NULL DEFAULT 'default' CHECK (font_size IN ('small', 'default', 'large')),
  pointer_cursors boolean NOT NULL DEFAULT false,
  underline_links boolean NOT NULL DEFAULT false,
  disable_animated boolean NOT NULL DEFAULT false,
  theme text NOT NULL DEFAULT 'dark' CHECK (theme = 'dark'),
  diagram_style text NOT NULL DEFAULT 'mermaid' CHECK (diagram_style IN ('mermaid', 'uml')),
  ui_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('mention', 'assignment', 'status_change', 'comment', 'project_update', 'announcement', 'due_date', 'pr_review', 'team_update')),
  in_app boolean NOT NULL DEFAULT true,
  email boolean NOT NULL DEFAULT false,
  slack boolean NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, event_type)
);

CREATE TABLE IF NOT EXISTS user_notification_settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  quiet_hours_enabled boolean NOT NULL DEFAULT false,
  quiet_start time,
  quiet_end time,
  quiet_tz text,
  digest text NOT NULL DEFAULT 'off' CHECK (digest IN ('off', 'daily', 'weekly')),
  digest_hour smallint NOT NULL DEFAULT 9 CHECK (digest_hour BETWEEN 0 AND 23),
  slack_webhook_enc text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS custom_emojis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shortcode text NOT NULL UNIQUE CHECK (shortcode ~ '^[a-z0-9_]+$'),
  media_id uuid NOT NULL REFERENCES media_objects(id) ON DELETE CASCADE,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS custom_emojis_created_by_idx ON custom_emojis (created_by);
`;