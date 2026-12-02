import { issueChannel, getPubSub } from "@cline/cache";
import type { ActivityType } from "@cline/config/constants";
import { asc, eq } from "drizzle-orm";
import type { Database } from "../client.js";
import { getDb } from "../client.js";
import { issueActivity, users } from "../schema/index.js";

type ActivityWriter = Pick<Database, "insert">;

function pack(value: unknown): unknown {
  if (value === undefined) return null;
  return value;
}

export async function recordIssueActivity(
  db: ActivityWriter,
  input: {
    issueId: string;
    actorId?: string | null;
    actorAppId?: string | null;
    type: ActivityType;
    fromValue?: unknown;
    toValue?: unknown;
  },
): Promise<void> {
  await db.insert(issueActivity).values({
    issueId: input.issueId,
    actorId: input.actorId ?? null,
    actorAppId: input.actorAppId ?? null,
    type: input.type,
    fromValue: pack(input.fromValue),
    toValue: pack(input.toValue),
  });
}

export async function notifyIssue(issueId: string): Promise<void> {
  try {
    const pubsub = await getPubSub();
    await pubsub.publish(issueChannel(issueId), JSON.stringify({ issueId, at: new Date().toISOString() }));
  } catch {
    // Redis fan-out is optional. The feed is stored in Postgres.
  }
}

export type IssueActivityRecord = {
  id: string;
  issueId: string;
  actorId: string | null;
  actorAppId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  type: ActivityType;
  fromValue: unknown;
  toValue: unknown;
  createdAt: string;
};

export async function listIssueActivity(issueId: string): Promise<IssueActivityRecord[]> {
  const rows = await getDb()
    .select({
      id: issueActivity.id,
      issueId: issueActivity.issueId,
      actorId: issueActivity.actorId,
      actorAppId: issueActivity.actorAppId,
      actorName: users.name,
      actorEmail: users.email,
      type: issueActivity.type,
      fromValue: issueActivity.fromValue,
      toValue: issueActivity.toValue,
      createdAt: issueActivity.createdAt,
    })
    .from(issueActivity)
    .leftJoin(users, eq(issueActivity.actorId, users.id))
    .where(eq(issueActivity.issueId, issueId))
    .orderBy(asc(issueActivity.createdAt));
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}
