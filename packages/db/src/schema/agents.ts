/** Agent columns live on `issues`, `issue_comments`, and `issue_activity` (migration 0016). */
export const AGENT_DELEGATE_COLUMNS = ["delegate_app_id", "delegated_by", "delegated_at"] as const;