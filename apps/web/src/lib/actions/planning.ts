"use server";

import {
  addReleaseIssues,
  addWorkflowState,
  assignWorkflow,
  bindDeployScript,
  bindingsForWorkflowState,
  createDeployScript,
  createInitiative,
  createInitiativeUpdate,
  createProjectMilestone,
  createProjectStatus,
  createProjectUpdate,
  createRelease,
  createView,
  createWorkflow,
  deleteDeployScript,
  deleteProjectMilestone,
  deleteProjectStatus,
  deleteProjectTemplate,
  deleteView,
  deleteWorkflowState,
  ensureUpcomingCycles,
  listTeamCycles,
  buildReleaseDraft,
  getIssueById,
  getIssueByKey,
  getWorkspaceSettings,
  issueIdsForScope,
  publishReleaseNotes,
  setReleaseIssueWaived,
  setReleasePullWaived,
  linkSubInitiative,
  listMilestonesForProjects,
  listReleases,
  markReleaseReleased,
  removeReleaseIssue,
  resolveWorkflow,
  runDeploy,
  saveProjectTemplate,
  setInitiativeProjects,
  setIssueCycle,
  setIssueProjects,
  setIssueRelease,
  setProjectLabels,
  setProjectStatus,
  setProjectTeams,
  deleteRoadmapView,
  publishRoadmapView,
  saveRoadmapView,
  setRoadmapVisibility,
  updateRoadmapItem,
  setWorkflowTransitions,
  testDeployScript,
  transitionIssue,
  unbindDeployScript,
  unlinkSubInitiative,
  updateDeployScript,
  updateInitiative,
  updateProject,
  updateProjectMilestone,
  updateProjectStatus,
  updatePublicRoadmap,
  updateRelease,
  updateTeamCycleSettings,
  updateView,
  updateWorkflow,
  updateWorkflowState,
  type BoardIssue,
} from "@cline/db";
import type { ViewFilter } from "@cline/helpers";
import type { HealthValue, InitiativeStatus, ProjectStatusCategory, ReleaseStatus, WorkflowCategory, WorkflowScope } from "@cline/config/constants";
import { revalidatePath } from "next/cache";
import { captureCycleDiff } from "../analytics/cycle-diff";
import { captureServerEvent } from "../analytics/server";
import { actor, actorId, audit, requireAdmin } from "../action-context";

function refresh() {
  revalidatePath("/", "layout");
}

export async function updateProjectAction(input: { id: string; name?: string; summary?: string; leadId?: string | null; priority?: string; health?: string; targetDate?: string | null; startDate?: string | null; icon?: string | null; color?: string; publicOnRoadmap?: boolean }) {
  await actorId();
  const project = await updateProject(input);
  await audit("project.updated", "project", input.id, { fields: Object.keys(input) });
  refresh();
  return project;
}

export async function setProjectStatusAction(projectId: string, statusId: string) {
  const userId = await actorId();
  const project = await setProjectStatus(projectId, statusId, userId);
  await audit("project.status_changed", "project", projectId, { statusId, actorId: userId });
  refresh();
  return project;
}

export async function setProjectTeamsAction(projectId: string, teamIds: string[]) {
  await actorId();
  await setProjectTeams(projectId, teamIds);
  await audit("project.teams_set", "project", projectId, { teamIds });
  refresh();
}

export async function createProjectUpdateAction(input: { projectId: string; health: string; bodyMd: string }) {
  const authorId = await actorId();
  const update = await createProjectUpdate({ ...input, authorId });
  await audit("project.update_created", "project", input.projectId, { health: input.health });
  refresh();
  return update;
}

export async function saveMilestoneAction(input: { id?: string; projectId?: string; name: string; description?: string; targetDate?: string | null; completed?: boolean }) {
  await actorId();
  if (input.id) {
    await updateProjectMilestone({ ...input, id: input.id });
    await audit("project.milestone_updated", "project_milestone", input.id, {});
    refresh();
    return input.id;
  }
  if (!input.projectId) throw new Error("A milestone needs a project.");
  const milestone = await createProjectMilestone({ projectId: input.projectId, name: input.name, description: input.description, targetDate: input.targetDate });
  await audit("project.milestone_created", "project_milestone", milestone.id, { projectId: input.projectId });
  refresh();
  return milestone.id;
}

export async function deleteMilestoneAction(id: string) {
  await actorId();
  await deleteProjectMilestone(id);
  await audit("project.milestone_deleted", "project_milestone", id, {});
  refresh();
}

export async function saveProjectStatusAction(input: { id?: string; name: string; category: ProjectStatusCategory; color?: string }) {
  await requireAdmin();
  if (input.id) {
    await updateProjectStatus({ id: input.id, name: input.name, category: input.category, color: input.color });
    await audit("project_status.updated", "project_status", input.id, {});
    refresh();
    return input.id;
  }
  const status = await createProjectStatus({ name: input.name, category: input.category, color: input.color });
  await audit("project_status.created", "project_status", status.id, {});
  refresh();
  return status.id;
}

export async function deleteProjectStatusAction(id: string) {
  await requireAdmin();
  await deleteProjectStatus(id);
  await audit("project_status.deleted", "project_status", id, {});
  refresh();
}

export async function saveProjectTemplateAction(input: { id?: string; name: string; bodyMd?: string; defaults?: { statusId?: string | null; priority?: string | null; teamIds?: string[]; leadId?: string | null; health?: string | null } }) {
  const user = await actor();
  const template = await saveProjectTemplate({ ...input, createdBy: user.id });
  await audit("project_template.saved", "project_template", template.id, {});
  refresh();
  return template;
}

export async function deleteProjectTemplateAction(id: string) {
  await actorId();
  await deleteProjectTemplate(id);
  await audit("project_template.deleted", "project_template", id, {});
  refresh();
}

export async function setProjectLabelsAction(projectId: string, labelIds: string[]) {
  await actorId();
  await setProjectLabels(projectId, labelIds);
  await audit("project.labels_set", "project", projectId, { labelIds });
  refresh();
}

export async function createInitiativeAction(input: { name: string; description?: string; status?: InitiativeStatus; health?: HealthValue; ownerId?: string | null; targetDate?: string | null }) {
  await actorId();
  const settings = await getWorkspaceSettings();
  const initiative = await createInitiative({
    ...input,
    status: input.status ?? (settings.initiativeDefaults.status as InitiativeStatus),
    health: input.health ?? (settings.initiativeDefaults.health as HealthValue),
  });
  await audit("initiative.created", "initiative", initiative.id, { name: initiative.name });
  refresh();
  return initiative;
}

export async function updateInitiativeAction(input: { id: string; name?: string; description?: string; status?: InitiativeStatus; health?: HealthValue; ownerId?: string | null; targetDate?: string | null; publicOnRoadmap?: boolean }) {
  await actorId();
  const initiative = await updateInitiative(input);
  await audit("initiative.updated", "initiative", input.id, {});
  refresh();
  return initiative;
}

export async function linkInitiativeProjectsAction(initiativeId: string, projectIds: string[]) {
  await actorId();
  await setInitiativeProjects(initiativeId, projectIds);
  await audit("initiative.projects_set", "initiative", initiativeId, { projectIds });
  refresh();
}

export async function linkSubInitiativeAction(parentId: string, childId: string) {
  await actorId();
  await linkSubInitiative(parentId, childId);
  await audit("initiative.linked", "initiative", parentId, { childId });
  refresh();
}

export async function unlinkSubInitiativeAction(parentId: string, childId: string) {
  await actorId();
  await unlinkSubInitiative(parentId, childId);
  await audit("initiative.unlinked", "initiative", parentId, { childId });
  refresh();
}

export async function createInitiativeUpdateAction(input: { initiativeId: string; health: HealthValue; bodyMd: string }) {
  const authorId = await actorId();
  await createInitiativeUpdate({ ...input, authorId });
  await audit("initiative.update_created", "initiative", input.initiativeId, { health: input.health });
  refresh();
}

export async function saveViewAction(input: { id?: string; name: string; description?: string; scope?: "personal" | "team" | "workspace"; teamId?: string | null; filters?: ViewFilter; layout?: "board" | "list"; groupBy?: string | null; shared?: boolean }) {
  const user = await actor();
  if (input.id) {
    const view = await updateView({ ...input, id: input.id, actorId: user.id, actorRole: user.role });
    await audit("view.updated", "view", view.id, {});
    refresh();
    return view;
  }
  if (input.scope === "workspace" && user.role !== "admin") throw new Error("Only an admin can save a workspace view.");
  const view = await createView({ ...input, ownerId: user.id, createdBy: user.id });
  await audit("view.created", "view", view.id, { name: view.name });
  refresh();
  return view;
}

export async function deleteViewAction(id: string) {
  const user = await actor();
  await deleteView(id, user.id, user.role);
  await audit("view.deleted", "view", id, {});
  refresh();
}

export async function saveWorkflowAction(input: { id?: string; name: string; scope?: WorkflowScope; teamId?: string | null }) {
  await requireAdmin();
  if (input.id) {
    await updateWorkflow({ id: input.id, name: input.name, scope: input.scope, teamId: input.teamId });
    await audit("workflow.updated", "workflow", input.id, {});
    refresh();
    return input.id;
  }
  const workflow = await createWorkflow(input);
  await audit("workflow.created", "workflow", workflow.id, { name: workflow.name });
  refresh();
  return workflow.id;
}

export async function saveWorkflowStateAction(input: { id?: string; workflowId?: string; name: string; category: WorkflowCategory; color?: string; isInitial?: boolean; isRelease?: boolean }) {
  await requireAdmin();
  if (input.id) {
    await updateWorkflowState({ ...input, id: input.id });
    await audit("workflow.state_updated", "workflow_state", input.id, {});
    refresh();
    return input.id;
  }
  if (!input.workflowId) throw new Error("Pick a workflow.");
  await addWorkflowState({ workflowId: input.workflowId, name: input.name, category: input.category, color: input.color, isInitial: input.isInitial, isRelease: input.isRelease });
  await audit("workflow.state_added", "workflow", input.workflowId, { name: input.name });
  refresh();
  return input.workflowId;
}

export async function deleteWorkflowStateAction(id: string) {
  await requireAdmin();
  await deleteWorkflowState(id);
  await audit("workflow.state_deleted", "workflow_state", id, {});
  refresh();
}

export async function setWorkflowTransitionsAction(workflowId: string, edges: { fromStateId: string; toStateId: string; name?: string; requiresReleaseDate?: boolean }[]) {
  await requireAdmin();
  await setWorkflowTransitions(workflowId, edges);
  await audit("workflow.transitions_set", "workflow", workflowId, { count: edges.length });
  refresh();
}

export async function assignWorkflowAction(input: { workflowId: string; projectId?: string | null; boardId?: string | null }) {
  await requireAdmin();
  await assignWorkflow(input);
  await audit("workflow.assigned", "workflow", input.workflowId, { projectId: input.projectId, boardId: input.boardId });
  refresh();
}

export async function createReleaseAction(input: { name: string; version?: string; tagName?: string; releaseDate?: string | null; notesMd?: string; issueIds?: string[]; status?: ReleaseStatus }) {
  const user = await actor();
  const settings = await getWorkspaceSettings();
  const release = await createRelease({ ...input, createdBy: user.id });
  const status = input.status ?? (settings.releaseDefaults.status as ReleaseStatus);
  if (status === "archived") {
    const archived = await updateRelease({ id: release.id, status: "archived" });
    await audit("release.created", "release", archived.id, { name: archived.name });
    refresh();
    return archived;
  }
  await audit("release.created", "release", release.id, { name: release.name });
  refresh();
  return release;
}

export async function updateReleaseAction(input: { id: string; name?: string; version?: string; tagName?: string; releaseDate?: string | null; notesMd?: string; status?: ReleaseStatus; repoId?: string | null }) {
  await actorId();
  const release = await updateRelease(input);
  await audit("release.updated", "release", input.id, {});
  refresh();
  return release;
}

export async function addReleaseIssuesAction(releaseId: string, issueIds: string[]) {
  await actorId();
  await addReleaseIssues(releaseId, issueIds);
  await audit("release.issues_added", "release", releaseId, { issueIds });
  refresh();
}

export async function removeReleaseIssueAction(releaseId: string, issueId: string) {
  await actorId();
  await removeReleaseIssue(releaseId, issueId);
  await audit("release.issue_removed", "release", releaseId, { issueId });
  refresh();
}

export async function addReleaseIssueKeyAction(releaseId: string, keyOrId: string) {
  await actorId();
  const ref = keyOrId.trim();
  const issue = /^[0-9a-f-]{36}$/i.test(ref) ? await getIssueById(ref) : await getIssueByKey(ref);
  if (!issue || issue.trashedAt) throw new Error("No issue matches that key.");
  await addReleaseIssues(releaseId, [issue.id]);
  await audit("release.issues_added", "release", releaseId, { issueId: issue.id, key: ref });
  refresh();
}

export async function addReleaseScopeAction(releaseId: string, scope: { projectId?: string | null; cycleId?: string | null }) {
  await actorId();
  const ids = await issueIdsForScope(scope);
  if (ids.length === 0) throw new Error(scope.projectId ? "That project has no issues." : "That cycle has no issues.");
  await addReleaseIssues(releaseId, ids);
  await audit("release.issues_added", "release", releaseId, { count: ids.length, ...scope });
  refresh();
}

export async function waiveReleaseIssueAction(releaseId: string, issueId: string, waived: boolean) {
  await actorId();
  await setReleaseIssueWaived(releaseId, issueId, waived);
  await audit("release.issue_waived", "release", releaseId, { issueId, waived });
  refresh();
}

export async function waiveReleasePullAction(releaseId: string, externalLinkId: string, waived: boolean) {
  await actorId();
  await setReleasePullWaived(releaseId, externalLinkId, waived);
  await audit("release.pr_waived", "release", releaseId, { externalLinkId, waived });
  refresh();
}

export async function draftReleaseNotesAction(releaseId: string) {
  await actorId();
  const notesMd = await buildReleaseDraft(releaseId);
  await updateRelease({ id: releaseId, notesMd });
  await audit("release.drafted", "release", releaseId, { agent: false });
  refresh();
  return notesMd;
}

export async function draftReleaseWithAgentAction(releaseId: string) {
  const user = await actor();
  const notesMd = await buildReleaseDraft(releaseId);
  await updateRelease({ id: releaseId, notesMd });
  let rewritten = notesMd;
  let agent = false;
  try {
    const { resolveAgentProvider } = await import("../agent/provider");
    const { completeChat } = await import("../agent/complete");
    const provider = await resolveAgentProvider(user.id);
    if (provider) {
      const result = await completeChat({
        provider,
        system: "Rewrite these release notes in a calm product voice. Keep every issue key and every URL exactly. Do not add issues or pull requests. Do not mention internal comments. Return markdown only.",
        messages: [{ role: "user", content: notesMd }],
        tools: false,
        signal: AbortSignal.timeout(50_000),
        onText: () => undefined,
      });
      if (result.kind === "ok" && result.text.trim()) {
        rewritten = result.text.trim();
        agent = true;
        await updateRelease({ id: releaseId, notesMd: rewritten });
      }
    }
  } catch (error) {
    console.error("release note rewrite failed", error);
  }
  await audit("release.drafted", "release", releaseId, { agent });
  refresh();
  return { notesMd: rewritten, agent };
}

export async function publishReleaseAction(releaseId: string) {
  const user = await actor();
  await publishReleaseNotes(releaseId, user.id);
  await audit("release.published", "release", releaseId, {});
  refresh();
}

export async function markReleaseReleasedAction(releaseId: string, releaseDate?: string | null) {
  const user = await actor();
  const release = await markReleaseReleased(releaseId, { releaseDate, actorId: user.id });
  await audit("release.released", "release", releaseId, { releaseDate });
  refresh();
  return release;
}

export async function setIssueReleaseAction(issueId: string, releaseId: string | null) {
  const user = await actor();
  await setIssueRelease(issueId, releaseId, user.id);
  await audit("issue.release_set", "issue", issueId, { releaseId });
  refresh();
}

export async function setIssueCycleAction(issueId: string, cycleId: string | null) {
  const user = await actor();
  await setIssueCycle(issueId, cycleId, user.id);
  await audit("issue.cycle_set", "issue", issueId, { cycleId });
  refresh();
}

export async function transitionIssueAction(input: { id: string; toStateId?: string | null; state?: BoardIssue["state"]; releaseDate?: string | null }): Promise<BoardIssue | null> {
  const user = await actor();
  const issue = await transitionIssue({ ...input, actorId: user.id, enforce: true });
  await audit("issue.state_changed", "issue", input.id, { toStateId: input.toStateId, state: input.state });
  captureServerEvent(user.id, "issue_moved", { issueId: input.id, state: input.state ?? null, toStateId: input.toStateId ?? null });
  refresh();
  return issue;
}

export async function updateTeamCycleSettingsAction(input: { teamId: string; enabled?: boolean; durationWeeks?: number; startDay?: number; cooldownWeeks?: number; upcomingCount?: number; autoAddStarted?: boolean; rolloverUnfinished?: boolean }) {
  const userId = await actorId();
  const before = await listTeamCycles(input.teamId);
  const settings = await updateTeamCycleSettings(input);
  captureServerEvent(userId, "cycle_settings_updated", { teamId: input.teamId, enabled: settings.enabled });
  captureCycleDiff(userId, before, await listTeamCycles(input.teamId));
  await audit("cycle.settings_updated", "team", input.teamId, { enabled: settings.enabled });
  refresh();
  return settings;
}

export async function ensureCyclesAction(teamId?: string) {
  const userId = await actorId();
  const before = await listTeamCycles(teamId);
  const created = await ensureUpcomingCycles(teamId);
  captureCycleDiff(userId, before, await listTeamCycles(teamId));
  return created;
}

export async function saveDeployScriptAction(input: { id?: string; name: string; description?: string; language: "javascript" | "shell"; source: string; timeoutMs?: number }) {
  const user = await requireAdmin();
  const script = input.id ? await updateDeployScript({ ...input, id: input.id }) : await createDeployScript({ ...input, createdBy: user.id });
  await audit(input.id ? "deploy_script.updated" : "deploy_script.created", "deploy_script", script.id, { name: script.name });
  refresh();
  return script;
}

export async function deleteDeployScriptAction(id: string) {
  await requireAdmin();
  await deleteDeployScript(id);
  await audit("deploy_script.deleted", "deploy_script", id, {});
  refresh();
}

export async function testDeployScriptAction(id: string) {
  const user = await requireAdmin();
  const run = await testDeployScript(id, user.id);
  await audit("deploy_script.tested", "deploy_script", id, { status: run.status });
  refresh();
  return run;
}

export async function bindDeployScriptAction(input: { scriptId: string; trigger: "workflow_stage"; workflowStateId?: string | null; teamId?: string | null }) {
  await requireAdmin();
  const binding = await bindDeployScript(input);
  await audit("deploy_script.bound", "deploy_binding", binding.id, { trigger: input.trigger });
  refresh();
  return binding;
}

export async function unbindDeployScriptAction(id: string) {
  await requireAdmin();
  await unbindDeployScript(id);
  await audit("deploy_script.unbound", "deploy_binding", id, {});
  refresh();
}

export async function runDeployAction(input: { scriptId?: string; bindingId?: string; issueId?: string | null; trigger?: "workflow_stage" | "test" }) {
  const user = await actor();
  if (input.trigger === "test" && user.role !== "admin") throw new Error("Only an admin can test a script.");
  const run = await runDeploy({ ...input, actorId: user.id });
  await audit("deploy.ran", "deploy_run", run.id, { status: run.status, issueId: input.issueId });
  refresh();
  return run;
}

export async function updateRoadmapAction(input: { slug?: string; title?: string; summary?: string; published?: boolean }) {
  await requireAdmin();
  const roadmap = await updatePublicRoadmap(input);
  await audit("roadmap.updated", "roadmap", roadmap.id, { slug: roadmap.slug, published: roadmap.published });
  refresh();
  return roadmap;
}

export async function setRoadmapVisibilityAction(input: { kind: "project" | "initiative" | "issue"; id: string; visible: boolean }) {
  await actorId();
  await setRoadmapVisibility(input);
  await audit("roadmap.visibility", input.kind, input.id, { visible: input.visible });
  refresh();
}

export async function updateRoadmapItemAction(input: {
  kind: "project" | "initiative" | "issue";
  id: string;
  publicSummary?: string;
  quarter?: string;
  bucket?: string;
  column?: string;
  publicOnRoadmap?: boolean;
}) {
  await actorId();
  await updateRoadmapItem(input);
  await audit("roadmap.item", input.kind, input.id, { bucket: input.bucket, column: input.column, publicOnRoadmap: input.publicOnRoadmap });
  refresh();
}

export async function saveRoadmapViewAction(input: {
  id?: string | null;
  name: string;
  layout: "timeline" | "columns" | "list";
  teamId?: string | null;
  projectId?: string | null;
  initiativeId?: string | null;
  labelId?: string | null;
}) {
  const user = await actor();
  const view = await saveRoadmapView({ ...input, createdBy: user.id });
  await audit("roadmap.view_saved", "roadmap_view", view.id, { name: view.name });
  refresh();
  return view;
}

export async function publishRoadmapViewAction(id: string) {
  await actorId();
  const view = await publishRoadmapView(id);
  await audit("roadmap.view_published", "roadmap_view", id, {});
  refresh();
  return view;
}

export async function deleteRoadmapViewAction(id: string) {
  await actorId();
  await deleteRoadmapView(id);
  await audit("roadmap.view_deleted", "roadmap_view", id, {});
  refresh();
}

export async function loadIssueDeliveryAction(issueId: string) {
  await actorId();
  const issue = await getIssueById(issueId);
  if (!issue) return null;
  const projectIds = issue.projectId ? [issue.projectId] : [];
  const [workflow, releases, milestones, bindings] = await Promise.all([
    resolveWorkflow({ boardId: issue.boardId, projectId: issue.projectId }),
    listReleases(),
    listMilestonesForProjects(projectIds),
    bindingsForWorkflowState(issue.workflowStateId),
  ]);
  return {
    states: workflow?.states ?? [],
    releases,
    milestones,
    bindings,
  };
}

export async function setIssueMilestoneAction(issueId: string, projectId: string, milestoneId: string | null, links: { projectId: string; milestoneId?: string | null; isPrimary?: boolean }[]) {
  const user = await actor();
  const next = links.map((link) => (link.projectId === projectId ? { ...link, milestoneId } : link));
  if (!next.some((link) => link.projectId === projectId)) next.push({ projectId, milestoneId, isPrimary: next.length === 0 });
  const issue = await setIssueProjects(issueId, next, user.id);
  await audit("issue.milestone_set", "issue", issueId, { projectId, milestoneId });
  refresh();
  return issue;
}
