"use server";

import type { EstimateScale } from "@cline/config";
import {
  addIssueResource,
  listBoards,
  listCycles,
  listLabels,
  listMembers,
  listProjects,
  listRepos,
  listTeamsForUser,
  saveRepo,
  type BoardItem,
  type CycleItem,
  type LabelRecord,
  type ProjectItem,
} from "@cline/db";
import { revalidatePath } from "next/cache";
import { actor, audit } from "../action-context";

export type NewIssueTeam = { id: string; key: string; name: string; color: string; estimateScale: EstimateScale };
export type NewIssueMember = { id: string; name: string | null; email: string };
export type NewIssueRepo = { id: string; fullName: string; teamId: string | null };

export type NewIssueOptions = {
  teams: NewIssueTeam[];
  boards: BoardItem[];
  members: NewIssueMember[];
  projects: ProjectItem[];
  labels: Pick<LabelRecord, "id" | "name" | "color" | "teamId">[];
  cycles: CycleItem[];
  repos: NewIssueRepo[];
};

/** Everything the New Issue modal needs in one round trip. */
export async function loadNewIssueOptionsAction(): Promise<NewIssueOptions> {
  const user = await actor();
  const [teams, boards, members, projects, labels, cycles, repos] = await Promise.all([
    listTeamsForUser({ id: user.id, role: user.role }),
    listBoards(),
    listMembers(),
    listProjects(),
    listLabels({ scope: "issue" }),
    listCycles(),
    listRepos().catch(() => []),
  ]);
  return {
    teams: teams.map((team) => ({ id: team.id, key: team.key, name: team.name, color: team.color, estimateScale: team.estimateScale })),
    boards,
    members: members.filter((member) => member.status === "active").map((member) => ({ id: member.id, name: member.name, email: member.email })),
    projects,
    labels: labels.map((label) => ({ id: label.id, name: label.name, color: label.color, teamId: label.teamId })),
    cycles,
    repos: repos.map((repo) => ({ id: repo.id, fullName: repo.fullName, teamId: repo.teamId })),
  };
}

/** Attaches a Git repo to a freshly created issue as a linked resource. Unknown owner/name repos are registered first. */
export async function attachIssueRepoAction(input: { issueId: string; fullName: string; teamId?: string | null }) {
  const user = await actor();
  const fullName = input.fullName.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/$/, "");
  if (!/^[^/\s]+\/[^/\s]+$/.test(fullName)) throw new Error("Use a GitHub repo like owner/name.");
  const known = (await listRepos().catch(() => [])).some((repo) => repo.fullName === fullName);
  if (!known) await saveRepo({ fullName, teamId: input.teamId ?? null });
  const resource = await addIssueResource({
    issueId: input.issueId,
    kind: "link",
    title: fullName,
    url: `https://github.com/${fullName}`,
    actorId: user.id,
  });
  await audit("issue.repo_linked", "issue", input.issueId, { repo: fullName });
  revalidatePath("/");
  return resource;
}
