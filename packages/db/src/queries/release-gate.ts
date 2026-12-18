import { displayIssueKey } from "@cline/config/constants";
import { and, desc, eq, isNotNull, ne, sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";
import { releaseIssues, releasePrWaivers, releases } from "../schema/releases.js";
import { createNotifications } from "./notifications.js";
import { draftReleaseNotes, releaseGateFrom, type GateIssue, type GatePull, type ReleaseBlocker, type ReleaseNoteIssue } from "./release-notes.js";

const VERSION = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/;

export type ReleaseGatePull = GatePull & { issueKey: string };

export type ReleaseGateIssue = {
  id: string;
  key: string;
  title: string;
  state: string;
  waived: boolean;
  pulls: ReleaseGatePull[];
};

export type ReleaseGate = {
  ready: boolean;
  blockers: ReleaseBlocker[];
  issues: ReleaseGateIssue[];
};

type IssueRow = {
  id: string;
  title: string;
  state: string;
  number: number;
  team_number: number | null;
  team_key: string | null;
  waived: boolean | null;
  trashed_at: Date | string | null;
};

type PullRow = {
  id: string;
  issue_id: string;
  title: string;
  state: string;
  url: string | null;
  external_id: string;
  waived: boolean;
};

function keyOf(row: IssueRow): string {
  return displayIssueKey({ number: Number(row.number), teamKey: row.team_key, teamNumber: row.team_number == null ? null : Number(row.team_number) });
}

async function loadRows(releaseId: string): Promise<{ issues: IssueRow[]; pulls: PullRow[]; labels: Map<string, string[]> }> {
  const db = getDb();
  const issues = asRows<IssueRow>(await db.execute(sql`
    select i.id::text as id, i.title, i.state::text as state, i.number, i.team_number, t.key as team_key,
      coalesce(ri.waived, false) as waived, i.trashed_at
    from issues i
    left join teams t on t.id = i.team_id
    left join release_issues ri on ri.issue_id = i.id and ri.release_id = ${releaseId}::uuid
    where i.release_id = ${releaseId}::uuid
       or i.id in (select issue_id from release_issues where release_id = ${releaseId}::uuid)
    order by i.number asc
  `));
  const ids = issues.map((issue) => issue.id);
  const pulls = ids.length === 0
    ? []
    : asRows<PullRow>(await db.execute(sql`
        select l.id::text as id, l.issue_id::text as issue_id, l.title, l.state, l.url, l.external_id,
          exists(select 1 from release_pr_waivers w where w.release_id = ${releaseId}::uuid and w.external_link_id = l.id) as waived
        from external_links l
        where l.kind = 'pr' and l.issue_id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
        order by l.created_at asc
      `));
  const labelRows = ids.length === 0
    ? []
    : asRows<{ issue_id: string; name: string }>(await db.execute(sql`
        select il.issue_id::text as issue_id, l.name
        from issue_labels il
        join labels l on l.id = il.label_id
        where il.issue_id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
        order by l.name asc
      `));
  const labels = new Map<string, string[]>();
  for (const row of labelRows) {
    const list = labels.get(row.issue_id) ?? [];
    list.push(row.name);
    labels.set(row.issue_id, list);
  }
  return { issues, pulls, labels };
}

export async function getReleaseGate(releaseId: string): Promise<ReleaseGate> {
  const { issues, pulls } = await loadRows(releaseId);
  const gateIssues: GateIssue[] = issues.map((issue) => ({
    id: issue.id,
    key: keyOf(issue),
    title: issue.title,
    state: issue.state,
    waived: Boolean(issue.waived),
    trashed: Boolean(issue.trashed_at),
  }));
  const gatePulls: GatePull[] = pulls.map((pull) => ({
    id: pull.id,
    issueId: pull.issue_id,
    title: pull.title,
    state: pull.state,
    url: pull.url,
    externalId: pull.external_id,
    waived: Boolean(pull.waived),
  }));
  const gate = releaseGateFrom(gateIssues, gatePulls);
  const byIssue = new Map<string, ReleaseGatePull[]>();
  for (const pull of gatePulls) {
    const issue = gateIssues.find((item) => item.id === pull.issueId);
    const list = byIssue.get(pull.issueId) ?? [];
    list.push({ ...pull, issueKey: issue?.key ?? "" });
    byIssue.set(pull.issueId, list);
  }
  return {
    ready: gate.ready,
    blockers: gate.blockers,
    issues: gateIssues
      .filter((issue) => !issue.trashed)
      .map((issue) => ({ id: issue.id, key: issue.key, title: issue.title, state: issue.state, waived: issue.waived, pulls: byIssue.get(issue.id) ?? [] })),
  };
}

export async function buildReleaseDraft(releaseId: string): Promise<string> {
  const { issues, pulls, labels } = await loadRows(releaseId);
  const notes: ReleaseNoteIssue[] = issues
    .filter((issue) => !issue.trashed_at)
    .map((issue) => ({
      key: keyOf(issue),
      title: issue.title,
      labels: labels.get(issue.id) ?? [],
      prs: pulls
        .filter((pull) => pull.issue_id === issue.id)
        .map((pull) => ({ url: pull.url, externalId: pull.external_id, title: pull.title })),
    }));
  return draftReleaseNotes(notes);
}

/** Recomputes the gate. Notifies the release creator only when it flips to ready. */
export async function refreshReleaseGate(releaseId: string): Promise<boolean> {
  const gate = await getReleaseGate(releaseId);
  const [row] = await getDb()
    .select({ ready: releases.gateReady, createdBy: releases.createdBy, name: releases.name, version: releases.version })
    .from(releases)
    .where(eq(releases.id, releaseId))
    .limit(1);
  if (!row || row.ready === gate.ready) return gate.ready;
  await getDb().update(releases).set({ gateReady: gate.ready }).where(eq(releases.id, releaseId));
  if (gate.ready && row.createdBy) {
    try {
      await createNotifications([
        {
          userId: row.createdBy,
          type: "release_ready",
          isPriority: true,
          eventId: `release-ready:${releaseId}:${Date.now()}`,
          payload: {
            title: `${row.name} is ready to publish`,
            body: row.version ? `Version ${row.version} has no open issues or unmerged pull requests left.` : "Every attached issue is done and every pull request is merged.",
            href: `/releases/${releaseId}`,
          },
        },
      ]);
    } catch (error) {
      console.error("release ready notification failed", error);
    }
  }
  return gate.ready;
}

export async function refreshReleaseGatesForIssue(issueId: string): Promise<void> {
  try {
    const rows = asRows<{ release_id: string }>(await getDb().execute(sql`
      select release_id::text as release_id from release_issues where issue_id = ${issueId}::uuid
      union
      select release_id::text as release_id from issues where id = ${issueId}::uuid and release_id is not null
    `));
    for (const row of rows) {
      if (row.release_id) await refreshReleaseGate(row.release_id);
    }
  } catch (error) {
    console.error("release gate refresh failed", error);
  }
}

export async function setReleaseIssueWaived(releaseId: string, issueId: string, waived: boolean): Promise<void> {
  const [row] = await getDb()
    .update(releaseIssues)
    .set({ waived })
    .where(and(eq(releaseIssues.releaseId, releaseId), eq(releaseIssues.issueId, issueId)))
    .returning({ issueId: releaseIssues.issueId });
  if (!row) throw new Error("That issue is not on this release.");
  await refreshReleaseGate(releaseId);
}

export async function setReleasePullWaived(releaseId: string, externalLinkId: string, waived: boolean): Promise<void> {
  const db = getDb();
  const linked = asRows<{ id: string }>(await db.execute(sql`
    select l.id::text as id
    from external_links l
    where l.id = ${externalLinkId}::uuid
      and l.kind = 'pr'
      and (
        l.issue_id in (select issue_id from release_issues where release_id = ${releaseId}::uuid)
        or l.issue_id in (select id from issues where release_id = ${releaseId}::uuid)
      )
  `));
  if (linked.length === 0) throw new Error("That pull request is not on this release.");
  if (waived) {
    await db.insert(releasePrWaivers).values({ releaseId, externalLinkId }).onConflictDoNothing();
  } else {
    await db.delete(releasePrWaivers).where(and(eq(releasePrWaivers.releaseId, releaseId), eq(releasePrWaivers.externalLinkId, externalLinkId)));
  }
  await refreshReleaseGate(releaseId);
}

export async function publishReleaseNotes(releaseId: string, publishedBy: string | null) {
  const db = getDb();
  const [release] = await db.select().from(releases).where(eq(releases.id, releaseId)).limit(1);
  if (!release) throw new Error("Release not found.");
  const version = release.version.trim();
  if (!VERSION.test(version)) throw new Error("Add a version such as 1.4 before publishing.");
  const gate = await getReleaseGate(releaseId);
  if (!gate.ready) throw new Error("This release is still blocked.");
  const [clash] = await db
    .select({ id: releases.id })
    .from(releases)
    .where(and(eq(releases.version, version), ne(releases.id, releaseId), isNotNull(releases.publishedAt)))
    .limit(1);
  if (clash) throw new Error("Another published release already uses that version.");
  await db.update(releases).set({ publishedAt: new Date(), publishedNotes: release.notesMd, publishedBy: publishedBy ?? null }).where(eq(releases.id, releaseId));
}

export type PublishedRelease = {
  id: string;
  name: string;
  version: string;
  publishedAt: string;
  notes: string;
};

export async function listPublishedReleases(): Promise<PublishedRelease[]> {
  const rows = await getDb().select().from(releases).where(isNotNull(releases.publishedAt)).orderBy(desc(releases.publishedAt));
  return rows.flatMap((row) => {
    if (!row.publishedAt) return [];
    return [{ id: row.id, name: row.name, version: row.version, publishedAt: row.publishedAt.toISOString(), notes: row.publishedNotes }];
  });
}

export async function getPublishedRelease(version: string): Promise<PublishedRelease | null> {
  const [row] = await getDb()
    .select()
    .from(releases)
    .where(and(eq(releases.version, version), isNotNull(releases.publishedAt)))
    .orderBy(desc(releases.publishedAt))
    .limit(1);
  if (!row?.publishedAt) return null;
  return { id: row.id, name: row.name, version: row.version, publishedAt: row.publishedAt.toISOString(), notes: row.publishedNotes };
}

export async function issueIdsForScope(filter: { projectId?: string | null; cycleId?: string | null }): Promise<string[]> {
  if (filter.projectId) {
    const rows = asRows<{ id: string }>(await getDb().execute(sql`
      select distinct i.id::text as id
      from issues i
      left join issue_projects ip on ip.issue_id = i.id
      where i.trashed_at is null and (i.project_id = ${filter.projectId}::uuid or ip.project_id = ${filter.projectId}::uuid)
    `));
    return rows.map((row) => row.id);
  }
  if (filter.cycleId) {
    const rows = asRows<{ id: string }>(await getDb().execute(sql`
      select id::text as id from issues where trashed_at is null and cycle_id = ${filter.cycleId}::uuid
    `));
    return rows.map((row) => row.id);
  }
  return [];
}
