"use server";

import { addWorkflowState, archiveTeam, assignWorkflow, createLabel, createWorkflow, listBoards, listTeamMembers, listWorkflows, removeTeamMember } from "@cline/db";
import type { WorkflowCategory } from "@cline/config/constants";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actor, actorId, audit, requireAdmin } from "../action-context";

function refresh(key?: string) {
  revalidatePath("/", "layout");
  revalidatePath("/settings/administration/teams");
  if (key) revalidatePath(`/settings/administration/teams/${key}`, "layout");
}

/** Remove the signed-in user from a team. Sole leads can still leave; admins keep workspace access. */
export async function leaveTeamAction(teamId: string) {
  const user = await actor();
  const id = z.string().uuid().parse(teamId);
  const members = await listTeamMembers(id);
  if (!members.some((member) => member.userId === user.id)) throw new Error("You are not a member of this team.");
  await removeTeamMember(id, user.id);
  await audit("team.member_left", "team", id, { userId: user.id });
  refresh();
}

/** Archive ("retire") a team. Issues stay attached; the team leaves the sidebar. */
export async function retireTeamAction(teamId: string) {
  await requireAdmin();
  const id = z.string().uuid().parse(teamId);
  await archiveTeam(id);
  await audit("team.archived", "team", id);
  refresh();
}

/** Create a label owned by one team (workspace labels stay inherited). */
export async function createTeamLabelAction(input: { teamId: string; name: string; color?: string; description?: string; parentId?: string | null }) {
  await actorId();
  const parsed = z
    .object({
      teamId: z.string().uuid(),
      name: z.string().trim().min(1).max(80),
      color: z.string().max(16).optional(),
      description: z.string().max(280).optional(),
      parentId: z.string().uuid().nullable().optional(),
    })
    .parse(input);
  const label = await createLabel({ ...parsed, scope: "issue" });
  await audit("label.created", "label", label.id, { name: label.name, teamId: parsed.teamId });
  revalidatePath("/", "layout");
  return label;
}

/** Give a team its own editable workflow, seeded from the default one, and attach it to the team's boards. */
export async function createTeamWorkflowAction(teamId: string) {
  await requireAdmin();
  const id = z.string().uuid().parse(teamId);
  const all = await listWorkflows();
  if (all.some((workflow) => workflow.scope === "team" && workflow.teamId === id)) throw new Error("This team already has its own statuses.");
  const base = all.find((workflow) => workflow.isDefault) ?? all[0];
  const boardsForTeam = (await listBoards()).filter((board) => board.teamId === id);
  const workflow = await createWorkflow({ name: "Team workflow", scope: "team", teamId: id });
  for (const state of base?.states ?? []) {
    await addWorkflowState({ workflowId: workflow.id, name: state.name, category: state.category as WorkflowCategory, color: state.color, isInitial: state.isInitial, isRelease: state.isRelease });
  }
  for (const board of boardsForTeam) await assignWorkflow({ workflowId: workflow.id, boardId: board.id });
  await audit("workflow.created", "workflow", workflow.id, { teamId: id, boards: boardsForTeam.length });
  refresh();
  return workflow.id;
}
