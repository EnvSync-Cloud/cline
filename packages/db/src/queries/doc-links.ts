import { displayIssueKey } from "@cline/config/constants";
import { extractIssueKeys } from "@cline/helpers";
import { and, eq, inArray, sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";
import { docLinks, docs, relationDismissals } from "../schema/docs.js";
import { issues } from "../schema/issues.js";
import { projects } from "../schema/projects.js";
import { releases } from "../schema/releases.js";
import { teams } from "../schema/workspace.js";
import type { DocLinkRecord, DocLinkTarget } from "../view.js";
import { getIssueByKey } from "./issues.js";

const TARGETS = new Set<DocLinkTarget>(["doc", "issue", "project", "release"]);

function isTarget(value: string): value is DocLinkTarget {
  return TARGETS.has(value as DocLinkTarget);
}

export async function listDocLinks(docId: string): Promise<DocLinkRecord[]> {
  const rows = await getDb().select().from(docLinks).where(eq(docLinks.docId, docId));
  if (rows.length === 0) return [];
  const ids = (type: DocLinkTarget) => rows.filter((row) => row.targetType === type).map((row) => row.targetId);
  const docIds = ids("doc");
  const issueIds = ids("issue");
  const projectIds = ids("project");
  const releaseIds = ids("release");
  const db = getDb();
  const [pages, issueRows, projectRows, releaseRows] = await Promise.all([
    docIds.length === 0 ? Promise.resolve([]) : db.select({ id: docs.id, title: docs.title }).from(docs).where(inArray(docs.id, docIds)),
    issueIds.length === 0
      ? Promise.resolve([])
      : db
          .select({ id: issues.id, title: issues.title, number: issues.number, teamNumber: issues.teamNumber, teamKey: teams.key })
          .from(issues)
          .leftJoin(teams, eq(issues.teamId, teams.id))
          .where(inArray(issues.id, issueIds)),
    projectIds.length === 0 ? Promise.resolve([]) : db.select({ id: projects.id, name: projects.name }).from(projects).where(inArray(projects.id, projectIds)),
    releaseIds.length === 0 ? Promise.resolve([]) : db.select({ id: releases.id, name: releases.name }).from(releases).where(inArray(releases.id, releaseIds)),
  ]);
  const pageTitle = new Map(pages.map((row) => [row.id, row.title]));
  const issueTitle = new Map(
    issueRows.map((row) => {
      const key = displayIssueKey({ teamKey: row.teamKey, teamNumber: row.teamNumber, number: row.number });
      return [row.id, `${key} ${row.title}`] as const;
    }),
  );
  const projectTitle = new Map(projectRows.map((row) => [row.id, row.name]));
  const releaseTitle = new Map(releaseRows.map((row) => [row.id, row.name]));
  const wanted = {
    doc: new Set(ids("doc")),
    issue: new Set(ids("issue")),
    project: new Set(ids("project")),
    release: new Set(ids("release")),
  };
  return rows.flatMap((row) => {
    if (!isTarget(row.targetType) || !wanted[row.targetType].has(row.targetId)) return [];
    const title =
      row.targetType === "doc"
        ? pageTitle.get(row.targetId)
        : row.targetType === "issue"
          ? issueTitle.get(row.targetId)
          : row.targetType === "project"
            ? projectTitle.get(row.targetId)
            : releaseTitle.get(row.targetId);
    if (!title) return [];
    const href =
      row.targetType === "doc"
        ? `/docs/${row.targetId}`
        : row.targetType === "issue"
          ? `/issues/${row.targetId}`
          : row.targetType === "project"
            ? `/projects/${row.targetId}`
            : `/releases/${row.targetId}`;
    return [{ id: row.id, docId: row.docId, targetType: row.targetType, targetId: row.targetId, title, href }];
  });
}

export async function addDocLink(docId: string, targetType: DocLinkTarget, targetId: string): Promise<DocLinkRecord | null> {
  if (!isTarget(targetType)) throw new Error("Unknown related item.");
  if (targetType === "doc" && targetId === docId) throw new Error("A document cannot relate to itself.");
  await getDb().insert(docLinks).values({ docId, targetType, targetId }).onConflictDoNothing({ target: [docLinks.docId, docLinks.targetType, docLinks.targetId] });
  const links = await listDocLinks(docId);
  return links.find((link) => link.targetType === targetType && link.targetId === targetId) ?? null;
}

export async function removeDocLink(docId: string, linkId: string): Promise<void> {
  await getDb().delete(docLinks).where(and(eq(docLinks.id, linkId), eq(docLinks.docId, docId)));
}

/** Drops document targets the viewer cannot open. Issues, projects, and releases stay. */
export async function filterVisibleDocLinks(links: DocLinkRecord[], userId: string): Promise<DocLinkRecord[]> {
  const docIds = links.filter((link) => link.targetType === "doc").map((link) => link.targetId);
  if (docIds.length === 0) return links;
  const result = await getDb().execute(sql`
    select id::text as id
    from docs
    where id in (${sql.join(docIds.map((id) => sql`${id}::uuid`), sql`, `)})
      and effective_doc_role(id, ${userId}::uuid) is not null
  `);
  const visible = new Set(asRows<{ id: string }>(result).map((row) => row.id));
  return links.filter((link) => link.targetType !== "doc" || visible.has(link.targetId));
}

export async function listIssueDocMentions(issueId: string): Promise<{ id: string; title: string; href: string; visibility: string; restricted: boolean }[]> {
  const result = await getDb().execute(sql`
    select d.id::text as id, d.title, d.visibility, d.restricted
    from doc_links l
    join docs d on d.id = l.doc_id
    where l.target_type = 'issue'
      and l.target_id = ${issueId}::uuid
      and d.kind = 'page'
    order by d.title asc, d.id asc
  `);
  return asRows<{ id: string; title: string; visibility: string; restricted: boolean | string }>(result).map((row) => {
    const restricted = row.restricted === true || row.restricted === "t" || row.restricted === "true";
    const published = row.visibility === "public" && !restricted;
    return {
      id: row.id,
      title: row.title,
      visibility: row.visibility,
      restricted,
      href: published ? `/p/doc-${row.id}` : `/docs/${row.id}`,
    };
  });
}

export async function listDocsForIssue(issueId: string, userId: string): Promise<{ id: string; title: string; href: string }[]> {
  const result = await getDb().execute(sql`
    select d.id::text as id, d.title
    from doc_links l
    join docs d on d.id = l.doc_id
    where l.target_type = 'issue'
      and l.target_id = ${issueId}::uuid
      and d.kind = 'page'
      and effective_doc_role(d.id, ${userId}::uuid) is not null
    order by d.title asc, d.id asc
  `);
  return asRows<{ id: string; title: string }>(result).map((row) => ({
    id: row.id,
    title: row.title,
    href: `/docs/${row.id}`,
  }));
}

export async function listPublicDocLinks(docId: string): Promise<{ title: string; href: string }[]> {
  const result = await getDb().execute(sql`
    select d.id::text as id, d.title
    from doc_links l
    join docs d on d.id = l.target_id
    where l.doc_id = ${docId}::uuid
      and l.target_type = 'doc'
      and d.kind = 'page'
      and d.visibility = 'public'
      and d.restricted = false
    order by d.title asc, d.id asc
  `);
  return asRows<{ id: string; title: string }>(result).map((row) => ({
    title: row.title,
    href: `/p/doc-${row.id}`,
  }));
}

/**
 * Inserts a doc↔issue link for each issue key in the text.
 * Keys that leave the body stay linked until someone removes them.
 * Returns how many new rows were inserted.
 */
export async function syncDocIssueLinks(docId: string, plainText: string): Promise<number> {
  const teamRows = await getDb().select({ key: teams.key }).from(teams);
  const keys = extractIssueKeys(plainText, teamRows.map((row) => row.key));
  let added = 0;
  for (const key of keys) {
    const issue = await getIssueByKey(key.raw);
    if (!issue || issue.trashedAt || issue.id === docId) continue;
    const inserted = await getDb()
      .insert(docLinks)
      .values({ docId, targetType: "issue", targetId: issue.id })
      .onConflictDoNothing({ target: [docLinks.docId, docLinks.targetType, docLinks.targetId] })
      .returning({ id: docLinks.id });
    added += inserted.length;
  }
  return added;
}

export async function dismissRelation(sourceType: "doc" | "issue", sourceId: string, targetType: DocLinkTarget, targetId: string): Promise<void> {
  if ((sourceType !== "doc" && sourceType !== "issue") || !isTarget(targetType)) throw new Error("Unknown related item.");
  if (sourceType === targetType && sourceId === targetId) return;
  await getDb().insert(relationDismissals).values({ sourceType, sourceId, targetType, targetId }).onConflictDoNothing();
}

export async function listDismissedRelations(sourceType: "doc" | "issue", sourceId: string): Promise<{ targetType: string; targetId: string }[]> {
  return getDb()
    .select({ targetType: relationDismissals.targetType, targetId: relationDismissals.targetId })
    .from(relationDismissals)
    .where(and(eq(relationDismissals.sourceType, sourceType), eq(relationDismissals.sourceId, sourceId)));
}
