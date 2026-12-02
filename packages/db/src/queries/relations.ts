import type { RelationType, RelationView, WorkflowState } from "@cline/config/constants";
import { displayIssueKey } from "@cline/config/constants";
import { relationView, wouldBlockCycle } from "@cline/helpers";
import { and, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { recordIssueActivity, notifyIssue } from "./issue-activity.js";
import { issueRelations, issues, teams } from "../schema/index.js";

export type IssueRelationRecord = {
  id: string;
  type: RelationView;
  otherId: string;
  otherKey: string;
  otherTitle: string;
  otherState: WorkflowState;
};

function isUnique(error: unknown): boolean {
  const code = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

async function blocksEdges(): Promise<{ from: string; to: string }[]> {
  const rows = await getDb().select({ from: issueRelations.issueId, to: issueRelations.relatedIssueId }).from(issueRelations).where(eq(issueRelations.type, "blocks"));
  return rows;
}

export async function listIssueRelations(issueId: string): Promise<IssueRelationRecord[]> {
  const db = getDb();
  const outgoing = await db
    .select({
      id: issueRelations.id,
      type: issueRelations.type,
      otherId: issues.id,
      otherTitle: issues.title,
      otherState: issues.state,
      otherNumber: issues.number,
      teamKey: teams.key,
      teamNumber: issues.teamNumber,
    })
    .from(issueRelations)
    .innerJoin(issues, eq(issueRelations.relatedIssueId, issues.id))
    .leftJoin(teams, eq(issues.teamId, teams.id))
    .where(eq(issueRelations.issueId, issueId));
  const incoming = await db
    .select({
      id: issueRelations.id,
      type: issueRelations.type,
      otherId: issues.id,
      otherTitle: issues.title,
      otherState: issues.state,
      otherNumber: issues.number,
      teamKey: teams.key,
      teamNumber: issues.teamNumber,
    })
    .from(issueRelations)
    .innerJoin(issues, eq(issueRelations.issueId, issues.id))
    .leftJoin(teams, eq(issues.teamId, teams.id))
    .where(eq(issueRelations.relatedIssueId, issueId));
  const rows: IssueRelationRecord[] = [];
  for (const row of outgoing) {
    rows.push({
      id: row.id,
      type: relationView(row.type, "out"),
      otherId: row.otherId,
      otherKey: displayIssueKey({ number: row.otherNumber, teamKey: row.teamKey, teamNumber: row.teamNumber }),
      otherTitle: row.otherTitle,
      otherState: row.otherState,
    });
  }
  for (const row of incoming) {
    if (row.type === "related") continue;
    rows.push({
      id: row.id,
      type: relationView(row.type, "in"),
      otherId: row.otherId,
      otherKey: displayIssueKey({ number: row.otherNumber, teamKey: row.teamKey, teamNumber: row.teamNumber }),
      otherTitle: row.otherTitle,
      otherState: row.otherState,
    });
  }
  return rows;
}

export async function linkIssues(input: { issueId: string; relatedIssueId: string; type: RelationType; actorId?: string | null }): Promise<void> {
  if (input.issueId === input.relatedIssueId) throw new Error("An issue cannot link to itself.");
  const db = getDb();
  const [related] = await db.select({ id: issues.id, title: issues.title, number: issues.number }).from(issues).where(eq(issues.id, input.relatedIssueId)).limit(1);
  const [source] = await db.select({ id: issues.id, title: issues.title, number: issues.number }).from(issues).where(eq(issues.id, input.issueId)).limit(1);
  if (!related || !source) throw new Error("Issue not found.");
  if (input.type === "blocks") {
    const edges = await blocksEdges();
    if (wouldBlockCycle(edges, input.issueId, input.relatedIssueId)) throw new Error("That link would create a blocks cycle.");
  }
  try {
    await db.transaction(async (tx) => {
      await tx.insert(issueRelations).values({
        issueId: input.issueId,
        relatedIssueId: input.relatedIssueId,
        type: input.type,
        createdBy: input.actorId ?? null,
      });
      const payload = { type: input.type, issueId: input.issueId, relatedIssueId: input.relatedIssueId };
      await recordIssueActivity(tx, { issueId: input.issueId, actorId: input.actorId, type: "relation_added", toValue: payload });
      await recordIssueActivity(tx, { issueId: input.relatedIssueId, actorId: input.actorId, type: "relation_added", toValue: payload });
    });
  } catch (error) {
    if (isUnique(error)) throw new Error("Those issues are already linked that way.");
    throw error;
  }
  await notifyIssue(input.issueId);
  await notifyIssue(input.relatedIssueId);
}

export async function unlinkIssues(input: { id: string; actorId?: string | null }): Promise<void> {
  const db = getDb();
  const [row] = await db.select().from(issueRelations).where(eq(issueRelations.id, input.id)).limit(1);
  if (!row) throw new Error("Link not found.");
  await db.transaction(async (tx) => {
    await tx.delete(issueRelations).where(eq(issueRelations.id, input.id));
    const payload = { type: row.type, issueId: row.issueId, relatedIssueId: row.relatedIssueId };
    await recordIssueActivity(tx, { issueId: row.issueId, actorId: input.actorId, type: "relation_removed", fromValue: payload });
    await recordIssueActivity(tx, { issueId: row.relatedIssueId, actorId: input.actorId, type: "relation_removed", fromValue: payload });
  });
  await notifyIssue(row.issueId);
  await notifyIssue(row.relatedIssueId);
}
