import {
  DEPLOY_LANGUAGES,
  DEPLOY_TRIGGERS,
  ESTIMATE_SCALES,
  HEALTH_VALUES,
  INITIATIVE_STATUSES,
  PROJECT_PRIORITIES,
  PROJECT_STATUS_CATEGORIES,
  RELEASE_STATUSES,
  TEAM_VISIBILITY,
  VIEW_LAYOUTS,
  VIEW_SCOPES,
  WORKFLOW_CATEGORIES,
  WORKFLOW_SCOPES,
  WORKFLOW_STATES,
} from "@cline/config";
import {
  addReleaseIssues,
  addTeamMember,
  addWorkflowState,
  archiveTeam,
  assertCanReadView,
  assignWorkflow,
  bindDeployScript,
  buildDeployPayload,
  createDeployScript,
  createInitiative,
  createInitiativeUpdate,
  createBoard,
  createProject,
  createProjectFromTemplate,
  createTeam,
  createProjectMilestone,
  createProjectStatus,
  createProjectUpdate,
  createRelease,
  createView,
  createWorkflow,
  cycleBurnup,
  deleteDeployScript,
  deleteProjectMilestone,
  deleteProjectStatus,
  deleteProjectTemplate,
  deleteView,
  deleteWorkflowState,
  ensureUpcomingCycles,
  getCycle,
  getDeployScript,
  getInitiative,
  getProject,
  getPublicRoadmap,
  getRelease,
  getTeamCycleSettings,
  getView,
  getWorkflow,
  linkSubInitiative,
  listDeployBindings,
  listDeployRuns,
  listDeployScripts,
  listInitiativeUpdates,
  listInitiatives,
  listBoards,
  listProjectMilestones,
  listProjectStatuses,
  listProjectTemplates,
  listProjectUpdates,
  listProjects,
  listReleases,
  listRoadmapFlags,
  listTeamCycles,
  listTeamMembers,
  listTeamsForUser,
  listViews,
  listWorkflows,
  markReleaseReleased,
  moveTeam,
  removeReleaseIssue,
  removeTeamMember,
  runDeploy,
  runView,
  saveProjectTemplate,
  setInitiativeProjects,
  setIssueCycle,
  setIssueRelease,
  setProjectLabels,
  setProjectStatus,
  setProjectTeams,
  setRoadmapVisibility,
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
  updateTeam,
  updateTeamCycleSettings,
  updateView,
  updateWorkflow,
  updateWorkflowState,
  type BoardIssue,
} from "@cline/db";
import type { ViewFilter } from "@cline/helpers";
import { recordAudit } from "@cline/integrations";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { requireAdmin, requireUser } from "./actor.js";

const uuid = z.string().uuid();
const health = z.enum(HEALTH_VALUES);
const initiativeStatus = z.enum(INITIATIVE_STATUSES);
const projectCategory = z.enum(PROJECT_STATUS_CATEGORIES);
const releaseStatus = z.enum(RELEASE_STATUSES);
const workflowCategory = z.enum(WORKFLOW_CATEGORIES);
const viewScope = z.enum(VIEW_SCOPES);
const workflowScope = z.enum(WORKFLOW_SCOPES);
const filterSchema = z.object({
  all: z.array(z.object({ field: z.string(), op: z.string(), value: z.unknown() })).optional(),
  any: z.array(z.object({ field: z.string(), op: z.string(), value: z.unknown() })).optional(),
});

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return { isError: true as const, content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }] };
}

async function audited(action: string, entityType: string, entityId: string, metadata?: Record<string, unknown>) {
  await recordAudit({ actorId: requireUser().id, action, entityType, entityId, metadata });
}

async function read(work: () => Promise<unknown>) {
  try {
    requireUser();
    return jsonText(await work());
  } catch (error) {
    return failure(error);
  }
}

async function write(action: string, entityType: string, entityId: string, work: () => Promise<unknown>, metadata?: Record<string, unknown>) {
  try {
    requireUser();
    const value = await work();
    await audited(action, entityType, entityId, metadata);
    return jsonText(value ?? { ok: true });
  } catch (error) {
    return failure(error);
  }
}

export function registerPlanningTools(server: McpServer) {
  server.tool(
    "create_team",
    "Create a team. Admin only. The shortcode is 2–6 characters, starts with a letter, and uses A–Z or 0–9.",
    {
      name: z.string().trim().min(1).max(80),
      key: z.string().trim().min(2).max(6),
      color: z.string().optional(),
      description: z.string().max(280).optional(),
      icon: z.string().max(32).nullable().optional(),
      visibility: z.enum(TEAM_VISIBILITY).optional(),
      parentTeamId: uuid.nullable().optional(),
    },
    async (input) => {
      try {
        const actor = requireAdmin();
        const team = await createTeam({ ...input, parentTeamId: input.parentTeamId ?? null, createdBy: actor.id });
        await audited("team.created", "team", team.id, { key: team.key, visibility: input.visibility ?? "public" });
        return jsonText(team);
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.tool(
    "get_team",
    "Read one active team by id or shortcode.",
    { id: uuid.optional(), key: z.string().trim().min(1).optional() },
    async ({ id, key }) => {
      try {
        const actor = requireUser();
        if (!id && !key) return failure(new Error("Pass a team id or shortcode."));
        const rows = await listTeamsForUser({ id: actor.id, role: actor.role });
        const shortcode = key?.trim().toUpperCase();
        const team = rows.find((row) => (id && row.id === id) || (shortcode && row.key === shortcode));
        if (!team) return failure(new Error("Team not found."));
        return jsonText(team);
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.tool(
    "update_team",
    "Update a team's name, shortcode, color, visibility, inheritance, or estimate scale. Admin only. Pass parentTeamId, or null, to move it.",
    {
      id: uuid,
      name: z.string().trim().min(1).max(80).optional(),
      key: z.string().trim().min(2).max(6).optional(),
      color: z.string().optional(),
      description: z.string().max(280).optional(),
      icon: z.string().max(32).nullable().optional(),
      visibility: z.enum(TEAM_VISIBILITY).optional(),
      inherit: z
        .object({
          workflow: z.boolean().optional(),
          labels: z.boolean().optional(),
          cycles: z.boolean().optional(),
          estimates: z.boolean().optional(),
        })
        .optional(),
      estimateScale: z.enum(ESTIMATE_SCALES).optional(),
      parentTeamId: uuid.nullable().optional(),
    },
    async (input) => {
      try {
        requireAdmin();
        const { parentTeamId, ...fields } = input;
        await updateTeam(fields);
        if (parentTeamId !== undefined) await moveTeam(input.id, parentTeamId);
        const changed = Object.keys(input).filter((key) => key !== "id");
        await audited("team.updated", "team", input.id, { fields: changed });
        return jsonText({ ok: true });
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.tool("archive_team", "Retire a team. This is the delete: issues stay attached and the team leaves the sidebar. Admin only.", { id: uuid }, async ({ id }) => {
    try {
      requireAdmin();
      await archiveTeam(id);
      await audited("team.archived", "team", id);
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("list_team_members", "List members of a team.", { teamId: uuid }, async ({ teamId }) => read(() => listTeamMembers(teamId)));
  server.tool(
    "add_team_member",
    "Add a user to a team, or change their team role. Admin only.",
    { teamId: uuid, userId: uuid, role: z.enum(["lead", "member"]).optional() },
    async ({ teamId, userId, role }) => {
      try {
        requireAdmin();
        const memberRole = role ?? "member";
        await addTeamMember(teamId, userId, memberRole);
        await audited("team.member_added", "team", teamId, { userId, role: memberRole });
        return jsonText({ ok: true });
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.tool("remove_team_member", "Remove a user from a team. Admin only.", { teamId: uuid, userId: uuid }, async ({ teamId, userId }) => {
    try {
      requireAdmin();
      await removeTeamMember(teamId, userId);
      await audited("team.member_removed", "team", teamId, { userId });
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("list_boards", "List boards. A new team starts with a General board.", {}, async () => read(() => listBoards()));
  server.tool(
    "create_board",
    "Create a board on a team.",
    { name: z.string().trim().min(1).max(80), teamId: uuid.nullable().optional() },
    async ({ name, teamId }) => {
      try {
        requireUser();
        const board = await createBoard({ name, teamId: teamId ?? null });
        await audited("board.created", "board", board.id, { name: board.name, teamId: board.teamId });
        return jsonText(board);
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.tool("list_projects", "List projects, including progress, health, and the active milestone.", { teamId: uuid.optional() }, async ({ teamId }) => read(() => listProjects(teamId)));
  server.tool("get_project", "Get one project with milestones, updates, and labels.", { id: uuid }, async ({ id }) => read(() => getProject(id)));
  server.tool(
    "create_project",
    "Create a project. It can belong to more than one team.",
    {
      name: z.string().min(1),
      summary: z.string().optional(),
      teamId: uuid.nullable().optional(),
      teamIds: z.array(uuid).optional(),
      leadId: uuid.nullable().optional(),
      status: z.string().optional(),
      statusId: uuid.nullable().optional(),
      priority: z.enum(PROJECT_PRIORITIES).optional(),
      targetDate: z.string().nullable().optional(),
      startDate: z.string().nullable().optional(),
      icon: z.string().max(64).nullable().optional(),
      color: z.string().max(32).nullable().optional(),
      templateId: uuid.nullable().optional(),
    },
    async (input) => {
      try {
        requireUser();
        const project = await createProject(input);
        await audited("project.created", "project", project.id, { name: project.name });
        return jsonText(project);
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.tool(
    "update_project",
    "Update a project's name, summary, health, dates, icon, color, teams, or roadmap visibility.",
    {
      id: uuid,
      name: z.string().min(1).optional(),
      summary: z.string().optional(),
      leadId: uuid.nullable().optional(),
      health: health.optional(),
      priority: z.enum(PROJECT_PRIORITIES).optional(),
      targetDate: z.string().nullable().optional(),
      startDate: z.string().nullable().optional(),
      icon: z.string().max(64).nullable().optional(),
      color: z.string().max(32).nullable().optional(),
      publicOnRoadmap: z.boolean().optional(),
      workflowId: uuid.nullable().optional(),
      teamIds: z.array(uuid).optional(),
    },
    async (input) => write("project.updated", "project", input.id, () => updateProject(input)),
  );
  server.tool(
    "post_project_update",
    "Post a project update. The chosen health becomes the project's health.",
    { projectId: uuid, health, bodyMd: z.string().min(1) },
    async (input) => {
      try {
        const actor = requireUser();
        await createProjectUpdate({ ...input, authorId: actor.id });
        await audited("project.update_created", "project", input.projectId, { health: input.health });
        return jsonText(await getProject(input.projectId));
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.tool("list_project_statuses", "List project statuses and whether each one is in use.", {}, async () => read(() => listProjectStatuses()));
  server.tool("create_project_status", "Create a project status. Admin only.", { name: z.string().min(1), category: projectCategory, color: z.string().optional() }, async (input) => {
    try {
      requireAdmin();
      const status = await createProjectStatus(input);
      await audited("project_status.created", "project_status", status.id, { name: status.name });
      return jsonText(status);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("update_project_status", "Rename or recategorize a project status. Admin only.", { id: uuid, name: z.string().optional(), category: projectCategory.optional(), color: z.string().optional(), position: z.number().int().optional() }, async (input) => {
    try {
      requireAdmin();
      await updateProjectStatus(input);
      await audited("project_status.updated", "project_status", input.id, {});
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("delete_project_status", "Delete a project status that is not in use. Admin only.", { id: uuid }, async ({ id }) => {
    try {
      requireAdmin();
      await deleteProjectStatus(id);
      await audited("project_status.deleted", "project_status", id, {});
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("set_project_teams", "Replace the teams a project belongs to.", { projectId: uuid, teamIds: z.array(uuid) }, async ({ projectId, teamIds }) => write("project.teams_set", "project", projectId, async () => {
    await setProjectTeams(projectId, teamIds);
    return getProject(projectId);
  }));
  server.tool("list_project_milestones", "List milestones on a project.", { projectId: uuid }, async ({ projectId }) => read(() => listProjectMilestones(projectId)));
  server.tool("create_project_milestone", "Add a milestone to a project.", { projectId: uuid, name: z.string().min(1), description: z.string().optional(), targetDate: z.string().nullable().optional() }, async (input) => {
    try {
      requireUser();
      const milestone = await createProjectMilestone(input);
      await audited("project.milestone_created", "project_milestone", milestone.id, { projectId: input.projectId });
      return jsonText(milestone);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("update_project_milestone", "Update or complete a milestone.", { id: uuid, name: z.string().optional(), description: z.string().optional(), targetDate: z.string().nullable().optional(), completed: z.boolean().optional(), position: z.number().int().optional() }, async (input) => write("project.milestone_updated", "project_milestone", input.id, async () => {
    await updateProjectMilestone(input);
    return { ok: true };
  }));
  server.tool("delete_project_milestone", "Delete a milestone.", { id: uuid }, async ({ id }) => write("project.milestone_deleted", "project_milestone", id, async () => {
    await deleteProjectMilestone(id);
    return { ok: true };
  }));
  server.tool("list_project_updates", "List updates posted on a project.", { projectId: uuid }, async ({ projectId }) => read(() => listProjectUpdates(projectId)));
  server.tool("set_project_labels", "Replace the project-scoped labels on a project.", { projectId: uuid, labelIds: z.array(uuid) }, async ({ projectId, labelIds }) => write("project.labels_set", "project", projectId, async () => {
    await setProjectLabels(projectId, labelIds);
    return getProject(projectId);
  }));
  server.tool("list_project_templates", "List project templates.", {}, async () => read(() => listProjectTemplates()));
  server.tool(
    "create_project_template",
    "Create or update a project template. Pass id to update.",
    { id: uuid.optional(), name: z.string().min(1), bodyMd: z.string().optional(), defaults: z.object({ statusId: uuid.nullable().optional(), priority: z.string().nullable().optional(), health: z.string().nullable().optional(), teamIds: z.array(uuid).optional(), leadId: uuid.nullable().optional(), labelIds: z.array(uuid).optional(), milestones: z.array(z.object({ name: z.string(), description: z.string().optional(), targetDate: z.string().nullable().optional() })).optional() }).optional() },
    async (input) => {
      try {
        const actor = requireUser();
        const template = await saveProjectTemplate({ ...input, createdBy: actor.id });
        await audited("project_template.saved", "project_template", template.id, { name: template.name });
        return jsonText(template);
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.tool("delete_project_template", "Delete a project template.", { id: uuid }, async ({ id }) => write("project_template.deleted", "project_template", id, async () => {
    await deleteProjectTemplate(id);
    return { ok: true };
  }));
  server.tool("create_project_from_template", "Create a project from a template.", { templateId: uuid, name: z.string().min(1) }, async ({ templateId, name }) => {
    try {
      const actor = requireUser();
      const project = await createProjectFromTemplate(templateId, name, actor.id);
      await audited("project.created", "project", project.id, { templateId });
      return jsonText(project);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("set_project_status", "Move a project along its status workflow. The legacy status column follows the category.", { projectId: uuid, statusId: uuid }, async ({ projectId, statusId }) => write("project.status_changed", "project", projectId, () => setProjectStatus(projectId, statusId)));

  server.tool("list_initiatives", "List initiatives with rolled-up progress.", {}, async () => read(() => listInitiatives()));
  server.tool("get_initiative", "Get one initiative, including parents, children, and projects.", { id: uuid }, async ({ id }) => read(() => getInitiative(id)));
  server.tool("create_initiative", "Create an initiative. Pass icon as icon:<key> or an emoji, and color as a hex string.", { name: z.string().min(1), description: z.string().optional(), status: initiativeStatus.optional(), health: health.optional(), ownerId: uuid.nullable().optional(), targetDate: z.string().nullable().optional(), icon: z.string().max(64).nullable().optional(), color: z.string().max(32).nullable().optional(), projectIds: z.array(uuid).optional() }, async (input) => {
    try {
      requireUser();
      const initiative = await createInitiative(input);
      await audited("initiative.created", "initiative", initiative.id, { name: initiative.name });
      return jsonText(initiative);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("update_initiative", "Update an initiative name, description, status, health, icon, color, or roadmap visibility.", { id: uuid, name: z.string().optional(), description: z.string().optional(), status: initiativeStatus.optional(), health: health.optional(), ownerId: uuid.nullable().optional(), targetDate: z.string().nullable().optional(), icon: z.string().max(64).nullable().optional(), color: z.string().max(32).nullable().optional(), publicOnRoadmap: z.boolean().optional() }, async (input) => write("initiative.updated", "initiative", input.id, () => updateInitiative(input)));
  server.tool("link_initiative_project", "Attach a project to an initiative.", { initiativeId: uuid, projectId: uuid }, async ({ initiativeId, projectId }) => write("initiative.projects_set", "initiative", initiativeId, async () => {
    const initiative = await getInitiative(initiativeId);
    if (!initiative) throw new Error("Initiative not found.");
    await setInitiativeProjects(initiativeId, [...new Set([...initiative.projectIds, projectId])]);
    return getInitiative(initiativeId);
  }));
  server.tool("unlink_initiative_project", "Detach a project from an initiative.", { initiativeId: uuid, projectId: uuid }, async ({ initiativeId, projectId }) => write("initiative.projects_set", "initiative", initiativeId, async () => {
    const initiative = await getInitiative(initiativeId);
    if (!initiative) throw new Error("Initiative not found.");
    await setInitiativeProjects(initiativeId, initiative.projectIds.filter((id) => id !== projectId));
    return getInitiative(initiativeId);
  }));
  server.tool("link_sub_initiative", "Nest an initiative under a parent. Depth above five is refused.", { parentId: uuid, childId: uuid }, async ({ parentId, childId }) => write("initiative.linked", "initiative", parentId, async () => {
    await linkSubInitiative(parentId, childId);
    return getInitiative(parentId);
  }));
  server.tool("unlink_sub_initiative", "Remove a parent and child initiative link.", { parentId: uuid, childId: uuid }, async ({ parentId, childId }) => write("initiative.unlinked", "initiative", parentId, async () => {
    await unlinkSubInitiative(parentId, childId);
    return getInitiative(parentId);
  }));
  server.tool("post_initiative_update", "Post an initiative update and set its health.", { initiativeId: uuid, health, bodyMd: z.string().min(1) }, async (input) => {
    try {
      const actor = requireUser();
      await createInitiativeUpdate({ ...input, authorId: actor.id });
      await audited("initiative.update_created", "initiative", input.initiativeId, { health: input.health });
      return jsonText(await listInitiativeUpdates(input.initiativeId));
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("list_initiative_updates", "List updates on an initiative.", { initiativeId: uuid }, async ({ initiativeId }) => read(() => listInitiativeUpdates(initiativeId)));

  server.tool("list_views", "List saved views the signed-in user can open.", {}, async () => read(async () => {
    const actor = requireUser();
    const views = await listViews();
    const visible = [];
    for (const view of views) {
      try {
        await assertCanReadView(view, actor.id, actor.role);
        visible.push(view);
      } catch {
        // Skip views this actor cannot read.
      }
    }
    return visible;
  }));
  server.tool("get_view", "Get one saved view.", { id: uuid }, async ({ id }) => read(async () => {
    const actor = requireUser();
    const view = await getView(id);
    if (!view) throw new Error("View not found.");
    await assertCanReadView(view, actor.id, actor.role);
    return view;
  }));
  server.tool(
    "create_view",
    "Save a view. Workspace scope is admin-only.",
    { name: z.string().min(1), description: z.string().optional(), scope: viewScope.optional(), teamId: uuid.nullable().optional(), filters: filterSchema.optional(), layout: z.enum(VIEW_LAYOUTS).optional(), shared: z.boolean().optional() },
    async (input) => {
      try {
        const actor = requireUser();
        if (input.scope === "workspace" && actor.role !== "admin") throw new Error("Only an admin can save a workspace view.");
        const view = await createView({ ...input, filters: input.filters as ViewFilter | undefined, ownerId: actor.id, createdBy: actor.id });
        await audited("view.created", "view", view.id, { name: view.name });
        return jsonText(view);
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.tool("update_view", "Update a saved view. Only the owner or an admin can edit it.", { id: uuid, name: z.string().optional(), description: z.string().optional(), scope: viewScope.optional(), teamId: uuid.nullable().optional(), filters: filterSchema.optional(), layout: z.enum(VIEW_LAYOUTS).optional(), shared: z.boolean().optional() }, async (input) => {
    try {
      const actor = requireUser();
      const view = await updateView({ ...input, filters: input.filters as ViewFilter | undefined, actorId: actor.id, actorRole: actor.role });
      await audited("view.updated", "view", view.id, {});
      return jsonText(view);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("delete_view", "Delete a saved view. The All issues workspace view stays.", { id: uuid }, async ({ id }) => {
    try {
      const actor = requireUser();
      await deleteView(id, actor.id, actor.role);
      await audited("view.deleted", "view", id, {});
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("run_view", "Run a saved view and return the matching issues.", { id: uuid }, async ({ id }) => read(() => {
    const actor = requireUser();
    return runView(id, actor.id, actor.role);
  }));

  server.tool("list_workflows", "List workflows, including the default pipeline.", {}, async () => read(() => listWorkflows()));
  server.tool("get_workflow", "Get one workflow with states and transitions.", { id: uuid }, async ({ id }) => read(() => getWorkflow(id)));
  server.tool("create_workflow", "Create a workflow. Admin only.", { name: z.string().min(1), scope: workflowScope.optional(), teamId: uuid.nullable().optional() }, async (input) => {
    try {
      requireAdmin();
      const workflow = await createWorkflow(input);
      await audited("workflow.created", "workflow", workflow.id, { name: workflow.name });
      return jsonText(workflow);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("update_workflow", "Rename a workflow. Admin only. The default workflow stays open.", { id: uuid, name: z.string().optional(), scope: workflowScope.optional(), teamId: uuid.nullable().optional() }, async (input) => {
    try {
      requireAdmin();
      await updateWorkflow(input);
      await audited("workflow.updated", "workflow", input.id, {});
      return jsonText(await getWorkflow(input.id));
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("add_workflow_state", "Add a state to a custom workflow. Admin only.", { workflowId: uuid, name: z.string().min(1), category: workflowCategory, color: z.string().optional(), isInitial: z.boolean().optional(), isRelease: z.boolean().optional() }, async (input) => {
    try {
      requireAdmin();
      await addWorkflowState(input);
      await audited("workflow.state_added", "workflow", input.workflowId, { name: input.name });
      return jsonText(await getWorkflow(input.workflowId));
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("update_workflow_state", "Update a workflow state. Admin only.", { id: uuid, name: z.string().optional(), category: workflowCategory.optional(), color: z.string().optional(), position: z.number().int().optional(), isInitial: z.boolean().optional(), isRelease: z.boolean().optional() }, async (input) => {
    try {
      requireAdmin();
      await updateWorkflowState(input);
      await audited("workflow.state_updated", "workflow_state", input.id, {});
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("delete_workflow_state", "Delete a state from a custom workflow. Admin only.", { id: uuid }, async ({ id }) => {
    try {
      requireAdmin();
      await deleteWorkflowState(id);
      await audited("workflow.state_deleted", "workflow_state", id, {});
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("set_workflow_transitions", "Replace the allowed moves in a custom workflow. Admin only.", { workflowId: uuid, edges: z.array(z.object({ fromStateId: uuid, toStateId: uuid, name: z.string().optional(), requiresReleaseDate: z.boolean().optional() })) }, async ({ workflowId, edges }) => {
    try {
      requireAdmin();
      await setWorkflowTransitions(workflowId, edges);
      await audited("workflow.transitions_set", "workflow", workflowId, { count: edges.length });
      return jsonText(await getWorkflow(workflowId));
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("assign_workflow", "Assign a workflow to a project or a board. The board wins when both are set. Admin only.", { workflowId: uuid, projectId: uuid.nullable().optional(), boardId: uuid.nullable().optional() }, async (input) => {
    try {
      requireAdmin();
      await assignWorkflow(input);
      await audited("workflow.assigned", "workflow", input.workflowId, { projectId: input.projectId, boardId: input.boardId });
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });
  server.tool(
    "transition_issue",
    "Move an issue through its workflow. Illegal moves are rejected. Omit releaseDate on a release stage to be asked for one.",
    { id: uuid, toStateId: uuid.optional(), state: z.enum(WORKFLOW_STATES).optional(), releaseDate: z.string().nullable().optional() },
    async (input) => {
      try {
        const actor = requireUser();
        const issue = await transitionIssue({ ...input, state: input.state as BoardIssue["state"] | undefined, actorId: actor.id, enforce: true });
        if (!issue) throw new Error("Issue not found.");
        await audited("issue.state_changed", "issue", issue.id, { toStateId: input.toStateId, state: input.state });
        return jsonText(issue);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("list_releases", "List tag releases.", {}, async () => read(() => listReleases()));
  server.tool("get_release", "Get one release and its issues.", { id: uuid }, async ({ id }) => read(() => getRelease(id)));
  server.tool("create_release", "Create a release and optionally link issues.", { name: z.string().min(1), version: z.string().optional(), tagName: z.string().optional(), releaseDate: z.string().nullable().optional(), notesMd: z.string().optional(), issueIds: z.array(uuid).optional() }, async (input) => {
    try {
      const actor = requireUser();
      const release = await createRelease({ ...input, createdBy: actor.id });
      await audited("release.created", "release", release.id, { name: release.name });
      return jsonText(release);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("update_release", "Update a release.", { id: uuid, name: z.string().optional(), version: z.string().optional(), tagName: z.string().optional(), releaseDate: z.string().nullable().optional(), notesMd: z.string().optional(), status: releaseStatus.optional() }, async (input) => write("release.updated", "release", input.id, () => updateRelease(input)));
  server.tool("add_release_issues", "Link issues to a release.", { releaseId: uuid, issueIds: z.array(uuid) }, async ({ releaseId, issueIds }) => write("release.issues_added", "release", releaseId, async () => {
    await addReleaseIssues(releaseId, issueIds);
    return getRelease(releaseId);
  }));
  server.tool("remove_release_issue", "Unlink an issue from a release.", { releaseId: uuid, issueId: uuid }, async ({ releaseId, issueId }) => write("release.issue_removed", "release", releaseId, async () => {
    await removeReleaseIssue(releaseId, issueId);
    return getRelease(releaseId);
  }));
  server.tool("mark_release_released", "Mark a release released and move linked issues when their workflow allows it.", { releaseId: uuid, releaseDate: z.string().nullable().optional() }, async ({ releaseId, releaseDate }) => {
    try {
      const actor = requireUser();
      const release = await markReleaseReleased(releaseId, { releaseDate, actorId: actor.id });
      await audited("release.released", "release", releaseId, { releaseDate });
      return jsonText(release);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("set_issue_release", "Set or clear the release on an issue.", { issueId: uuid, releaseId: uuid.nullable() }, async ({ issueId, releaseId }) => write("issue.release_set", "issue", issueId, async () => {
    const actor = requireUser();
    await setIssueRelease(issueId, releaseId, actor.id);
    return { ok: true };
  }));

  server.tool("list_cycles", "List Linear-style cycles. Pass a team to follow that team's cycle owner.", { teamId: uuid.optional() }, async ({ teamId }) => read(() => listTeamCycles(teamId)));
  server.tool("get_cycle", "Get one cycle.", { id: uuid }, async ({ id }) => read(() => getCycle(id)));
  server.tool("get_team_cycle_settings", "Read a team's cycle settings. Inherited teams report the parent.", { teamId: uuid }, async ({ teamId }) => read(() => getTeamCycleSettings(teamId)));
  server.tool("update_team_cycle_settings", "Update cycle length, cooldown, and rollover. Inherited teams cannot be edited here.", { teamId: uuid, enabled: z.boolean().optional(), durationWeeks: z.number().int().min(1).max(8).optional(), startDay: z.number().int().min(0).max(6).optional(), cooldownWeeks: z.number().int().min(0).max(8).optional(), upcomingCount: z.number().int().min(0).max(8).optional(), autoAddStarted: z.boolean().optional(), rolloverUnfinished: z.boolean().optional() }, async (input) => write("cycle.settings_updated", "team", input.teamId, () => updateTeamCycleSettings(input)));
  server.tool("ensure_upcoming_cycles", "Generate the upcoming cycles for enabled teams.", { teamId: uuid.optional() }, async ({ teamId }) => write("cycle.ensured", "team", teamId ?? "workspace", () => ensureUpcomingCycles(teamId)));
  server.tool("cycle_burnup", "Burn-up points for a cycle. Each row is that day's scope and completed count.", { cycleId: uuid }, async ({ cycleId }) => read(() => cycleBurnup(cycleId)));
  server.tool("set_issue_cycle", "Put an issue on a cycle or clear it.", { issueId: uuid, cycleId: uuid.nullable() }, async ({ issueId, cycleId }) => write("issue.cycle_set", "issue", issueId, async () => {
    const actor = requireUser();
    await setIssueCycle(issueId, cycleId, actor.id);
    return { ok: true };
  }));

  server.tool("list_deploy_scripts", "List deploy scripts. Admin only.", {}, async () => read(async () => {
    requireAdmin();
    return listDeployScripts();
  }));
  server.tool("get_deploy_script", "Get one deploy script, including its source. Admin only.", { id: uuid }, async ({ id }) => read(async () => {
    requireAdmin();
    return getDeployScript(id);
  }));
  server.tool("create_deploy_script", "Create a sandboxed JavaScript or shell deploy script. Admin only.", { name: z.string().min(1), description: z.string().optional(), language: z.enum(DEPLOY_LANGUAGES), source: z.string().min(1), timeoutMs: z.number().int().optional() }, async (input) => {
    try {
      const actor = requireAdmin();
      const script = await createDeployScript({ ...input, createdBy: actor.id });
      await audited("deploy_script.created", "deploy_script", script.id, { name: script.name });
      return jsonText(script);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("update_deploy_script", "Edit a deploy script. Admin only.", { id: uuid, name: z.string().optional(), description: z.string().optional(), language: z.enum(DEPLOY_LANGUAGES).optional(), source: z.string().optional(), timeoutMs: z.number().int().optional() }, async (input) => {
    try {
      requireAdmin();
      const script = await updateDeployScript(input);
      await audited("deploy_script.updated", "deploy_script", script.id, {});
      return jsonText(script);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("delete_deploy_script", "Delete a deploy script. Admin only.", { id: uuid }, async ({ id }) => {
    try {
      requireAdmin();
      await deleteDeployScript(id);
      await audited("deploy_script.deleted", "deploy_script", id, {});
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("test_deploy_script", "Run a script with a test payload. Admin only.", { id: uuid }, async ({ id }) => {
    try {
      const actor = requireAdmin();
      const run = await testDeployScript(id, actor.id);
      await audited("deploy_script.tested", "deploy_script", id, { runId: run.id, status: run.status });
      return jsonText(run);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("list_deploy_bindings", "List script bindings. Admin only.", { scriptId: uuid.optional() }, async ({ scriptId }) => read(async () => {
    requireAdmin();
    return listDeployBindings(scriptId);
  }));
  server.tool("bind_deploy_script", "Bind a script to a workflow stage. Admin only.", { scriptId: uuid, trigger: z.enum(DEPLOY_TRIGGERS), workflowStateId: uuid.nullable().optional(), teamId: uuid.nullable().optional() }, async (input) => {
    try {
      requireAdmin();
      const binding = await bindDeployScript(input);
      await audited("deploy_script.bound", "deploy_binding", binding.id, { scriptId: input.scriptId, trigger: input.trigger });
      return jsonText(binding);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("unbind_deploy_script", "Remove a script binding. Admin only.", { id: uuid }, async ({ id }) => {
    try {
      requireAdmin();
      await unbindDeployScript(id);
      await audited("deploy_script.unbound", "deploy_binding", id, {});
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("run_deploy", "Run a bound or chosen deploy script. A test trigger is admin-only. Nothing runs until this tool is called.", { scriptId: uuid.optional(), bindingId: uuid.optional(), issueId: uuid.nullable().optional(), trigger: z.enum(["workflow_stage", "test"]).optional() }, async (input) => {
    try {
      const actor = input.trigger === "test" ? requireAdmin() : requireUser();
      const run = await runDeploy({ ...input, actorId: actor.id });
      await audited("deploy.ran", "deploy_run", run.id, { status: run.status, trigger: run.trigger });
      return jsonText(run);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("list_deploy_runs", "List recent deploy runs.", { limit: z.number().int().optional() }, async ({ limit }) => read(() => listDeployRuns(limit)));
  server.tool("preview_deploy_payload", "Show the generic payload a script would receive, without running it.", { trigger: z.enum(["workflow_stage", "test"]), issueId: uuid.nullable().optional() }, async (input) => read(() => buildDeployPayload(input)));

  server.tool("get_public_roadmap", "Read the public roadmap settings and per-item visibility.", {}, async () => read(async () => ({ roadmap: await getPublicRoadmap(), flags: await listRoadmapFlags() })));
  server.tool("update_public_roadmap", "Publish or rename the public roadmap. Admin only. A slug that matches a public snapshot is rejected.", { slug: z.string().optional(), title: z.string().optional(), summary: z.string().optional(), published: z.boolean().optional() }, async (input) => {
    try {
      requireAdmin();
      const roadmap = await updatePublicRoadmap(input);
      await audited("roadmap.updated", "roadmap", roadmap.id, { published: roadmap.published, slug: roadmap.slug });
      return jsonText(roadmap);
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("set_roadmap_visibility", "Opt a project, initiative, or issue in or out of the public roadmap.", { kind: z.enum(["project", "initiative", "issue"]), id: uuid, visible: z.boolean() }, async (input) => write("roadmap.visibility", input.kind, input.id, async () => {
    await setRoadmapVisibility(input);
    return { ok: true };
  }, { visible: input.visible }));
}
