// Removes rows created by the Playwright suite. Every record the suite creates is
// named with E2E_PREFIX, so cleanup never touches anything else.
import { connect } from "./session.mjs";

export const E2E_PREFIX = "[e2e]";

export async function purgeE2EData() {
  const sql = connect();
  const like = `${E2E_PREFIX}%`;
  try {
    const targets = await sql`select id from issues where title like ${like}`;
    const ids = targets.map((row) => row.id);
    let issues = [];
    let descriptionDocs = [];
    if (ids.length > 0) {
      await sql`delete from inbox_events where issue_id = any(${ids}::uuid[])`;
      await sql`update deploy_runs set issue_id = null where issue_id = any(${ids}::uuid[])`.catch(() => undefined);
      issues = await sql`delete from issues where id = any(${ids}::uuid[]) returning description_doc_id`;
      const docIds = issues.map((row) => row.description_doc_id).filter(Boolean);
      if (docIds.length > 0) {
        descriptionDocs = await sql`
          delete from docs d where d.id = any(${docIds}::uuid[])
            and not exists (select 1 from issues i where i.description_doc_id = d.id)
            and not exists (select 1 from projects p where p.description_doc_id = d.id)
          returning id`;
      }
    }
    const docs = await sql`
      delete from docs d where d.title like ${like}
        and not exists (select 1 from issues i where i.description_doc_id = d.id)
        and not exists (select 1 from projects p where p.description_doc_id = d.id)
      returning id`;
    const apps = await sql`delete from oauth_apps where name like ${like} returning id`;
    const labels = await sql`delete from labels where name like ${like} returning id`;
    const views = await sql`delete from views where name like ${like} returning id`.catch(() => []);
    return { issues: issues.length, docs: docs.length + descriptionDocs.length, oauthApps: apps.length, labels: labels.length, views: views.length };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
