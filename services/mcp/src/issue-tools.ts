import { ESTIMATE_SCALES, LABEL_SCOPES, RELATION_TYPES, RESOURCE_KINDS, WORKFLOW_STATES } from "@cline/config";
import {
  addIssueResource,
  archiveIssueTemplate,
  archiveLabel,
  createDocFromTemplate,
  createIssueComment,
  updateIssueComment,
  createIssueFromTemplate,
  createLabel,
  deleteIssueTimeEntry,
  deleteLabel,
  getIssueById,
  getIssueByKey,
  issueTimeRollup,
  linkIssues,
  listDocTemplates,
  listDocsByScope,
  listIssueFeed,
  listIssueRelations,
  listIssueResources,
  listIssueTemplates,
  listIssueTimeEntries,
  listLabels,
  listSubIssues,
  logIssueTime,
  mergeLabels,
  removeIssueResource,
  saveDocAsTemplate,
  saveDocTemplate,
  saveIssueTemplate,
  setIssueLabels,
  setIssueParent,
  setIssueProjects,
  setIssueTrashed,
  startIssueTimer,
  stopIssueTimer,
  unlinkIssues,
  updateIssue,
  updateLabel,
  updateTeam,
  type BoardIssue,
} from "@cline/db";
import { parseDuration } from "@cline/helpers/time";
import { recordAudit } from "@cline/integrations";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { requireAdmin, requireUser } from "./actor.js";

const uuid = z.string().uuid();
const stateSchema = z.enum(WORKFLOW_STATES);

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }],
  };
}

async function audited(action: string, entityType: string, entityId: string, metadata?: Record<string, unknown>) {
  await recordAudit({ actorId: requireUser().id, action, entityType, entityId, metadata });
}

async function resolveIssue(input: { issueId?: string; key?: string }): Promise<BoardIssue> {
  const issue = input.issueId ? await getIssueById(input.issueId) : input.key ? await getIssueByKey(input.key) : null;
  if (!issue) throw new Error("Issue not found.");
  return issue;
}

const issueRef = { issueId: uuid.optional(), key: z.string().min(1).optional() };

export function registerIssueTools(server: McpServer) {
  server.tool("get_issue_activity", "Chronological activity and comments for an issue.", issueRef, async (input) => {
    try {
      requireUser();
      const issue = await resolveIssue(input);
      return jsonText(await listIssueFeed(issue.id));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("add_issue_comment", "Add a comment on an issue.", { ...issueRef, body: z.string().min(1) }, async (input) => {
    try {
      const actor = requireUser();
      const issue = await resolveIssue(input);
      const comment = await createIssueComment({ issueId: issue.id, authorId: actor.id, body: input.body });
      await audited("issue.comment_created", "issue", issue.id, { commentId: comment.id });
      return jsonText(comment);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("update_issue_comment", "Replace the body of an existing issue comment.", { commentId: uuid, body: z.string().min(1) }, async ({ commentId, body }) => {
    try {
      requireUser();
      const comment = await updateIssueComment(commentId, body);
      if (!comment) return failure(new Error("Comment not found"));
      await audited("issue.comment_updated", "issue", comment.issueId, { commentId: comment.id });
      return jsonText(comment);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "link_issues",
    "Link two issues as related or blocks. blocked_by is the inverse of blocks.",
    { ...issueRef, relatedIssueId: uuid.optional(), relatedKey: z.string().optional(), type: z.enum(RELATION_TYPES) },
    async (input) => {
      try {
        const actor = requireUser();
        const issue = await resolveIssue(input);
        const related = await resolveIssue({ issueId: input.relatedIssueId, key: input.relatedKey });
        await linkIssues({ issueId: issue.id, relatedIssueId: related.id, type: input.type, actorId: actor.id });
        await audited("issue.relation_added", "issue", issue.id, { relatedIssueId: related.id, type: input.type });
        return jsonText(await listIssueRelations(issue.id));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("unlink_issues", "Remove an issue relation by its relation id.", { issueId: uuid, relationId: uuid }, async ({ issueId, relationId }) => {
    try {
      const actor = requireUser();
      await unlinkIssues({ id: relationId, actorId: actor.id });
      await audited("issue.relation_removed", "issue", issueId, { relationId });
      return jsonText(await listIssueRelations(issueId));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "list_labels",
    "List workspace labels. Members can read every scope.",
    {
      scope: z.enum(LABEL_SCOPES).optional(),
      teamId: uuid.nullable().optional(),
      includeArchived: z.boolean().optional(),
      query: z.string().optional(),
    },
    async (input) => {
      try {
        requireUser();
        return jsonText(await listLabels(input));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "create_label",
    "Create a workspace label.",
    {
      name: z.string().min(1),
      color: z.string().optional(),
      description: z.string().optional(),
      parentId: uuid.nullable().optional(),
      scope: z.enum(LABEL_SCOPES).optional(),
      teamId: uuid.nullable().optional(),
    },
    async (input) => {
      try {
        requireUser();
        const label = await createLabel(input);
        await audited("label.created", "label", label.id, { name: label.name });
        return jsonText(label);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "update_label",
    "Update a label name, color, description, or parent.",
    {
      id: uuid,
      name: z.string().min(1).optional(),
      color: z.string().optional(),
      description: z.string().optional(),
      parentId: uuid.nullable().optional(),
      teamId: uuid.nullable().optional(),
    },
    async (input) => {
      try {
        requireUser();
        const label = await updateLabel(input);
        await audited("label.updated", "label", label.id, { name: label.name });
        return jsonText(label);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("archive_label", "Archive or restore a label.", { id: uuid, archived: z.boolean().optional() }, async ({ id, archived }) => {
    try {
      requireUser();
      const label = await archiveLabel(id, archived ?? true);
      await audited("label.archived", "label", id, { archived: archived ?? true });
      return jsonText(label);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("merge_labels", "Merge a source label into a target label, then archive the source.", { sourceId: uuid, targetId: uuid }, async ({ sourceId, targetId }) => {
    try {
      requireUser();
      const label = await mergeLabels(sourceId, targetId);
      await audited("label.merged", "label", targetId, { sourceId });
      return jsonText(label);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("delete_label", "Permanently delete a label.", { id: uuid }, async ({ id }) => {
    try {
      requireUser();
      await deleteLabel(id);
      await audited("label.deleted", "label", id);
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("set_issue_labels", "Replace the labels on an issue.", { ...issueRef, labelIds: z.array(uuid) }, async (input) => {
    try {
      const actor = requireUser();
      const issue = await resolveIssue(input);
      const saved = await setIssueLabels(issue.id, input.labelIds, actor.id);
      await audited("issue.updated", "issue", issue.id, { fields: ["labels"] });
      return jsonText(saved);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("set_issue_estimate", "Set or clear an issue estimate. The value must fit the team's scale.", { ...issueRef, estimate: z.number().nullable() }, async (input) => {
    try {
      const actor = requireUser();
      const issue = await resolveIssue(input);
      const saved = await updateIssue({ id: issue.id, estimate: input.estimate, actorId: actor.id });
      await audited("issue.estimate_set", "issue", issue.id, { estimate: input.estimate });
      return jsonText(saved);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "list_issue_templates",
    "List issue templates. Pass teamId to include workspace templates and that team's templates.",
    { teamId: uuid.nullable().optional(), includeArchived: z.boolean().optional() },
    async (input) => {
      try {
        requireUser();
        return jsonText(await listIssueTemplates(input));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "create_issue_template",
    "Create an issue template.",
    {
      name: z.string().min(1),
      description: z.string().optional(),
      teamId: uuid.nullable().optional(),
      titleTemplate: z.string().optional(),
      bodyMd: z.string().optional(),
      labelIds: z.array(uuid).optional(),
      defaults: z
        .object({
          state: z.string().nullable().optional(),
          priority: z.string().nullable().optional(),
          estimate: z.number().nullable().optional(),
          assigneeId: uuid.nullable().optional(),
          projectId: uuid.nullable().optional(),
          dueOffsetDays: z.number().int().nullable().optional(),
        })
        .optional(),
    },
    async (input) => {
      try {
        const actor = requireUser();
        const saved = await saveIssueTemplate({ ...input, createdBy: actor.id });
        await audited("issue_template.created", "issue_template", saved.id, { name: saved.name });
        return jsonText(saved);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "update_issue_template",
    "Update an issue template.",
    {
      id: uuid,
      name: z.string().min(1),
      description: z.string().optional(),
      teamId: uuid.nullable().optional(),
      titleTemplate: z.string().optional(),
      bodyMd: z.string().optional(),
      labelIds: z.array(uuid).optional(),
      defaults: z
        .object({
          state: z.string().nullable().optional(),
          priority: z.string().nullable().optional(),
          estimate: z.number().nullable().optional(),
          assigneeId: uuid.nullable().optional(),
          projectId: uuid.nullable().optional(),
          dueOffsetDays: z.number().int().nullable().optional(),
        })
        .optional(),
    },
    async (input) => {
      try {
        requireUser();
        const saved = await saveIssueTemplate(input);
        await audited("issue_template.updated", "issue_template", saved.id, { name: saved.name });
        return jsonText(saved);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("archive_issue_template", "Archive or restore an issue template.", { id: uuid, archived: z.boolean().optional() }, async ({ id, archived }) => {
    try {
      requireUser();
      await archiveIssueTemplate(id, archived ?? true);
      await audited("issue_template.archived", "issue_template", id, { archived: archived ?? true });
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "create_issue_from_template",
    "Create an issue from a template. {{date}} and {{user}} are filled from the actor.",
    {
      templateId: uuid,
      title: z.string().optional(),
      teamId: uuid.nullable().optional(),
      boardId: uuid.nullable().optional(),
      projectId: uuid.nullable().optional(),
      state: stateSchema.optional(),
    },
    async (input) => {
      try {
        const actor = requireUser();
        const issue = await createIssueFromTemplate({ ...input, actorId: actor.id, actorName: actor.email });
        await audited("issue.created", "issue", issue.id, { templateId: input.templateId, number: issue.number });
        return jsonText(issue);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("list_doc_templates", "List document templates.", { teamId: uuid.nullable().optional() }, async ({ teamId }) => {
    try {
      requireUser();
      return jsonText(await listDocTemplates(teamId));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "create_doc_template",
    "Create a document template from plain text.",
    { name: z.string().min(1), description: z.string().optional(), icon: z.string().nullable().optional(), teamId: uuid.nullable().optional(), plainText: z.string().optional() },
    async (input) => {
      try {
        const actor = requireUser();
        const saved = await saveDocTemplate({ ...input, createdBy: actor.id });
        await audited("doc_template.created", "doc_template", saved.id, { name: saved.name });
        return jsonText(saved);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "create_doc_from_template",
    "Create a document from a template, copying its Yjs snapshot.",
    { templateId: uuid, title: z.string().optional(), teamId: uuid.nullable().optional(), projectId: uuid.nullable().optional(), folderId: uuid.nullable().optional() },
    async (input) => {
      try {
        const actor = requireUser();
        const doc = await createDocFromTemplate({ ...input, createdBy: actor.id });
        await audited("doc.created_from_template", "doc", doc.id, { templateId: input.templateId });
        return jsonText(doc);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "save_doc_as_template",
    "Save a live document as a template.",
    { docId: uuid, name: z.string().min(1), description: z.string().optional(), teamId: uuid.nullable().optional() },
    async (input) => {
      try {
        const actor = requireUser();
        const saved = await saveDocAsTemplate({ ...input, createdBy: actor.id });
        await audited("doc_template.created", "doc_template", saved.id, { docId: input.docId, name: saved.name });
        return jsonText(saved);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("list_docs_by_scope", "List documents for a team or a project.", { teamId: uuid.optional(), projectId: uuid.optional() }, async (input) => {
    try {
      requireUser();
      return jsonText(await listDocsByScope(input));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "set_issue_projects",
    "Replace the projects linked to an issue. The primary project mirrors issues.project_id.",
    {
      ...issueRef,
      links: z.array(z.object({ projectId: uuid, milestoneId: uuid.nullable().optional(), isPrimary: z.boolean().optional() })),
    },
    async (input) => {
      try {
        const actor = requireUser();
        const issue = await resolveIssue(input);
        const saved = await setIssueProjects(issue.id, input.links, actor.id);
        await audited("issue.projects_set", "issue", issue.id, { projectIds: input.links.map((link) => link.projectId) });
        return jsonText(saved);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("set_issue_parent", "Set or clear an issue parent. Parent cycles are rejected.", { ...issueRef, parentId: uuid.nullable() }, async (input) => {
    try {
      const actor = requireUser();
      const issue = await resolveIssue(input);
      const saved = await setIssueParent(issue.id, input.parentId, actor.id);
      await audited("issue.parent_set", "issue", issue.id, { parentId: input.parentId });
      return jsonText(saved);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("list_sub_issues", "List child issues.", issueRef, async (input) => {
    try {
      requireUser();
      const issue = await resolveIssue(input);
      return jsonText(await listSubIssues(issue.id));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "add_issue_resource",
    "Attach a link, pull request, branch, or attachment URL to an issue.",
    { ...issueRef, kind: z.enum(RESOURCE_KINDS), title: z.string().optional(), url: z.string().nullable().optional() },
    async (input) => {
      try {
        const actor = requireUser();
        const issue = await resolveIssue(input);
        const resource = await addIssueResource({ issueId: issue.id, kind: input.kind, title: input.title, url: input.url, actorId: actor.id });
        await audited("issue.resource_added", "issue", issue.id, { resourceId: resource.id, kind: input.kind });
        return jsonText(resource);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("remove_issue_resource", "Remove a resource from an issue.", { issueId: uuid, resourceId: uuid }, async ({ issueId, resourceId }) => {
    try {
      const actor = requireUser();
      await removeIssueResource(resourceId, actor.id);
      await audited("issue.resource_removed", "issue", issueId, { resourceId });
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("list_issue_resources", "List resources on an issue.", issueRef, async (input) => {
    try {
      requireUser();
      const issue = await resolveIssue(input);
      return jsonText(await listIssueResources(issue.id));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "log_issue_time",
    "Log manual time on an issue. Pass durationSeconds or a duration such as 90, 1h 30m, or 1:30.",
    { ...issueRef, durationSeconds: z.number().int().positive().optional(), duration: z.string().optional(), loggedOn: z.string().nullable().optional(), note: z.string().optional() },
    async (input) => {
      try {
        const actor = requireUser();
        const issue = await resolveIssue(input);
        const durationSeconds = input.durationSeconds ?? (input.duration ? parseDuration(input.duration) : null);
        if (!durationSeconds || durationSeconds < 1) throw new Error("Use minutes, 1h 30m, or 1:30.");
        const entry = await logIssueTime({ issueId: issue.id, userId: actor.id, durationSeconds, loggedOn: input.loggedOn, note: input.note });
        await audited("issue.time_logged", "issue", issue.id, { entryId: entry.id, durationSeconds });
        return jsonText(entry);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("start_issue_timer", "Start a timer on an issue. A running timer for this user is stopped first.", issueRef, async (input) => {
    try {
      const actor = requireUser();
      const issue = await resolveIssue(input);
      const entry = await startIssueTimer(issue.id, actor.id);
      await audited("issue.timer_started", "issue", issue.id, { entryId: entry.id });
      return jsonText(entry);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("stop_issue_timer", "Stop the signed-in user's running timer.", { issueId: uuid.optional() }, async ({ issueId }) => {
    try {
      const actor = requireUser();
      const entry = await stopIssueTimer(actor.id, issueId);
      if (entry) await audited("issue.timer_stopped", "issue", entry.issueId, { entryId: entry.id });
      return jsonText(entry);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("list_issue_time_entries", "List time entries for an issue.", issueRef, async (input) => {
    try {
      requireUser();
      const issue = await resolveIssue(input);
      return jsonText(await listIssueTimeEntries(issue.id));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("delete_issue_time_entry", "Delete a time entry. Members can delete their own; admins can delete any.", { issueId: uuid, entryId: uuid }, async ({ issueId, entryId }) => {
    try {
      const actor = requireUser();
      await deleteIssueTimeEntry(entryId, { id: actor.id, role: actor.role });
      await audited("issue.time_deleted", "issue", issueId, { entryId });
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "issue_time_rollup",
    "Sum logged time for an issue, a user, or a project. A running timer counts elapsed time.",
    { issueId: uuid.optional(), userId: uuid.optional(), projectId: uuid.optional() },
    async (input) => {
      try {
        requireUser();
        return jsonText(await issueTimeRollup(input));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("set_team_estimate_scale", "Set a team's estimate scale. Admin only.", { teamId: uuid, estimateScale: z.enum(ESTIMATE_SCALES) }, async ({ teamId, estimateScale }) => {
    try {
      const actor = requireAdmin();
      await updateTeam({ id: teamId, estimateScale });
      await recordAudit({ actorId: actor.id, action: "team.updated", entityType: "team", entityId: teamId, metadata: { fields: ["estimateScale"], estimateScale } });
      return jsonText({ ok: true, estimateScale });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("trash_issue", "Move an issue to the trash. Trashed issues leave the board.", issueRef, async (input) => {
    try {
      requireUser();
      const issue = await resolveIssue(input);
      const saved = await setIssueTrashed(issue.id, true);
      await audited("issue.trashed", "issue", issue.id);
      return jsonText(saved);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("restore_issue", "Restore a trashed issue.", issueRef, async (input) => {
    try {
      requireUser();
      const issue = await resolveIssue(input);
      const saved = await setIssueTrashed(issue.id, false);
      await audited("issue.restored", "issue", issue.id);
      return jsonText(saved);
    } catch (error) {
      return failure(error);
    }
  });
}
