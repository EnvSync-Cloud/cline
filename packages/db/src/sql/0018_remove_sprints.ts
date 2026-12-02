/**
 * Sprints were removed in favor of Cycles as the sole timebox primitive.
 * Forward-only: drops the sprints table, the issue/deploy-run sprint columns,
 * sprint activity rows, and the `sprint_complete` deploy trigger.
 */
export const migration0018 = `
DELETE FROM deploy_bindings WHERE trigger = 'sprint_complete';
ALTER TABLE deploy_bindings DROP CONSTRAINT IF EXISTS deploy_bindings_trigger_check;
ALTER TABLE deploy_bindings ADD CONSTRAINT deploy_bindings_trigger_check CHECK (trigger IN ('workflow_stage'));
ALTER TABLE deploy_bindings DROP CONSTRAINT IF EXISTS deploy_bindings_target_check;
ALTER TABLE deploy_bindings ADD CONSTRAINT deploy_bindings_target_check CHECK (trigger = 'workflow_stage' AND workflow_state_id IS NOT NULL);

DELETE FROM issue_activity WHERE type = 'sprint';
ALTER TABLE issue_activity DROP CONSTRAINT IF EXISTS issue_activity_type_check;
ALTER TABLE issue_activity ADD CONSTRAINT issue_activity_type_check CHECK (type IN (
  'created', 'title', 'description', 'state', 'priority', 'assignee', 'estimate', 'due_date',
  'label_added', 'label_removed', 'project_added', 'project_removed', 'relation_added', 'relation_removed',
  'parent', 'cycle', 'team', 'release', 'comment', 'link_added', 'branch_linked', 'pr_linked', 'delegate'
));

ALTER TABLE deploy_runs DROP COLUMN IF EXISTS sprint_id;
ALTER TABLE issues DROP CONSTRAINT IF EXISTS issues_sprint_id_fkey;
DROP INDEX IF EXISTS issues_sprint_idx;
ALTER TABLE issues DROP COLUMN IF EXISTS sprint_id;
DROP TABLE IF EXISTS sprints;
`;
