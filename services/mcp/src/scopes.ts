import type { McpActor } from "./actor.js";
import { currentActor } from "./actor.js";

/** Read-scoped even though the name does not start with list_ or get_. */
const READ_TOOLS = new Set(["run_hogql_query", "agent_chat_context"]);

/** Admin-only tools. Checked before the name heuristic so `list_deploy_scripts` stays admin. */
export const ADMIN_TOOLS = new Set([
  "set_team_estimate_scale",
  "create_team",
  "update_team",
  "archive_team",
  "add_team_member",
  "remove_team_member",
  "create_custom_emoji",
  "delete_custom_emoji",
  "save_repo",
  "connect_github",
  "disconnect_integration",
  "connect_integration",
  "test_integration",
  "rotate_integration_webhook_secret",
  "list_github_remote_repos",
  "install_repo_webhook",
  "save_project_webhook",
  "set_project_webhook_enabled",
  "test_project_webhook",
  "run_repo_sync",
  "push_release_tag",
  "set_automations",
  "create_project_status",
  "update_project_status",
  "delete_project_status",
  "create_workflow",
  "update_workflow",
  "add_workflow_state",
  "update_workflow_state",
  "delete_workflow_state",
  "set_workflow_transitions",
  "assign_workflow",
  "list_deploy_scripts",
  "get_deploy_script",
  "create_deploy_script",
  "update_deploy_script",
  "delete_deploy_script",
  "test_deploy_script",
  "list_deploy_bindings",
  "bind_deploy_script",
  "unbind_deploy_script",
  "update_public_roadmap",
  "set_security_policy",
  "revoke_all_sessions",
  "create_oauth_app",
  "update_oauth_app",
  "rotate_oauth_secret",
  "rotate_webhook_secret",
  "set_oauth_app_enabled",
  "delete_doc",
  "delete_folder",
  "list_members",
  "list_oauth_apps",
  "get_oauth_app",
  "list_webhook_deliveries",
  "list_oauth_authorizations",
  "revoke_oauth_authorization",
  "get_usage",
  "list_usage_limits",
  "set_usage_limit",
  "start_workspace_export",
  "get_workspace_export",
  "list_workspace_exports",
  "preview_import",
  "run_import",
  "list_import_jobs",
  "get_import_job",
  "get_otel_config",
  "set_otel_config",
  "list_otel_services",
  "list_otel_traces",
  "reindex_knowledge",
]);

function neededScope(name: string): "read" | "write" | "admin" | "connectors" | "media" {
  if (ADMIN_TOOLS.has(name)) return "admin";
  if (READ_TOOLS.has(name)) return "read";
  if (name.startsWith("connectors_")) return "connectors";
  if (name.startsWith("media_")) return "media";
  if (/^(list_|get_|unread_|search_|count_|preview_)/.test(name)) return "read";
  return "write";
}

/** Personal API keys are limited. A null scope list is a session, workspace key, or stdio actor. */
export function assertToolScope(name: string) {
  let actor: McpActor;
  try {
    actor = currentActor();
  } catch {
    return;
  }
  if (actor.isAgent) {
    if (ADMIN_TOOLS.has(name) || name === "delegate_issue" || name === "undelegate_issue" || name === "update_issue" || name === "create_issue") {
      throw new Error("This agent cannot call that tool.");
    }
    const readLike = name === "agent_chat_context" || /^(list_|get_|unread_|search_|count_|preview_)/.test(name);
    if (!readLike && name !== "post_agent_comment" && name !== "set_agent_issue_state") {
      throw new Error("This agent cannot call that tool.");
    }
    const granted = new Set(actor.scopes ?? []);
    const canRead = granted.has("read") || granted.has("write") || granted.has("comments:create");
    if (readLike && !canRead) throw new Error("This agent cannot call that tool.");
    if (name === "post_agent_comment" && !granted.has("comments:create") && !granted.has("write")) throw new Error("This agent cannot call that tool.");
    if (name === "set_agent_issue_state" && !granted.has("write")) throw new Error("This agent cannot call that tool.");
    return;
  }
  const scopes = actor.scopes;
  if (scopes == null) return;
  const granted = new Set(scopes);
  if (granted.has("admin")) return;
  const need = neededScope(name);
  if (need === "admin") throw new Error("This API key cannot call that tool.");
  if (need === "read" && (granted.has("read") || granted.has("write"))) return;
  if (need === "write" && granted.has("write")) return;
  if (need === "connectors" && (granted.has("connectors") || granted.has("write"))) return;
  if (need === "media" && (granted.has("media") || granted.has("write"))) return;
  throw new Error("This API key cannot call that tool.");
}
