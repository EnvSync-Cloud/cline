"use server";

import type { EstimateScale, TeamInherit, TeamVisibility } from "@cline/config";
import { ESTIMATE_SCALES, TEAM_VISIBILITY } from "@cline/config";
import { addTeamMember, archiveTeam, createTeam, moveTeam, removeTeamMember, setTeamMemberRole, updateTeam } from "@cline/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, requireAdmin } from "../action-context";

const visibilitySchema = z.enum(TEAM_VISIBILITY);

function refresh() {
  revalidatePath("/", "layout");
  revalidatePath("/settings/administration/teams");
}

export async function createTeamAction(input: {
  name: string;
  key: string;
  color?: string;
  description?: string;
  icon?: string | null;
  visibility?: TeamVisibility;
  parentTeamId?: string | null;
}) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(80),
      key: z.string().trim().min(2).max(6),
      color: z.string().optional(),
      description: z.string().max(280).optional(),
      icon: z.string().max(32).nullable().optional(),
      visibility: visibilitySchema.optional(),
      parentTeamId: z.string().uuid().nullable().optional(),
    })
    .parse(input);
  const team = await createTeam({ ...parsed, createdBy: admin.id });
  await audit("team.created", "team", team.id, { key: team.key, visibility: parsed.visibility ?? "public" });
  refresh();
  return team;
}

export async function updateTeamAction(input: {
  id: string;
  name?: string;
  key?: string;
  color?: string;
  description?: string;
  icon?: string | null;
  visibility?: TeamVisibility;
  inherit?: Partial<TeamInherit>;
  estimateScale?: EstimateScale;
}) {
  await requireAdmin();
  const parsed = z
    .object({
      id: z.string().uuid(),
      name: z.string().trim().min(1).max(80).optional(),
      key: z.string().trim().min(2).max(6).optional(),
      color: z.string().optional(),
      description: z.string().max(280).optional(),
      icon: z.string().max(32).nullable().optional(),
      visibility: visibilitySchema.optional(),
      inherit: z
        .object({
          workflow: z.boolean().optional(),
          labels: z.boolean().optional(),
          cycles: z.boolean().optional(),
          estimates: z.boolean().optional(),
        })
        .optional(),
      estimateScale: z.enum(ESTIMATE_SCALES).optional(),
    })
    .parse(input);
  await updateTeam(parsed);
  await audit("team.updated", "team", parsed.id, { fields: Object.keys(parsed).filter((key) => key !== "id") });
  refresh();
}

export async function moveTeamAction(teamId: string, parentTeamId: string | null) {
  await requireAdmin();
  const id = z.string().uuid().parse(teamId);
  const parent = parentTeamId ? z.string().uuid().parse(parentTeamId) : null;
  await moveTeam(id, parent);
  await audit("team.moved", "team", id, { parentTeamId: parent });
  refresh();
}

export async function archiveTeamAction(teamId: string) {
  await requireAdmin();
  const id = z.string().uuid().parse(teamId);
  await archiveTeam(id);
  await audit("team.archived", "team", id);
  refresh();
}

export async function addTeamMemberAction(teamId: string, userId: string, role: "lead" | "member") {
  await requireAdmin();
  const team = z.string().uuid().parse(teamId);
  const user = z.string().uuid().parse(userId);
  const memberRole = z.enum(["lead", "member"]).parse(role);
  await addTeamMember(team, user, memberRole);
  await audit("team.member_added", "team", team, { userId: user, role: memberRole });
  refresh();
}

export async function removeTeamMemberAction(teamId: string, userId: string) {
  await requireAdmin();
  const team = z.string().uuid().parse(teamId);
  const user = z.string().uuid().parse(userId);
  await removeTeamMember(team, user);
  await audit("team.member_removed", "team", team, { userId: user });
  refresh();
}

export async function setTeamMemberRoleAction(teamId: string, userId: string, role: "lead" | "member") {
  await addTeamMemberAction(teamId, userId, role);
}
