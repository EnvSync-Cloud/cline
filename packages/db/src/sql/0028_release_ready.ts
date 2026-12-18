/** Let the inbox store a release-ready notice. */
export const migration0028 = `
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (
  type IN (
    'mention', 'assignment', 'status_change', 'comment', 'project_update', 'announcement',
    'due_date', 'pr_review', 'branch_linked', 'pr_linked', 'team_update', 'webhook_event',
    'release_ready'
  )
);
`;
