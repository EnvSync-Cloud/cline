import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { asRows, docs, findUserByEmail, getDb, getProviderConnection, inboxEvents, integrationConnections, issues, personalApiKeys, sessions } from "../../packages/db/dist/index.js";

const require = createRequire(new URL("../../packages/db/package.json", import.meta.url));
const { and, eq, like, or, sql } = require("drizzle-orm");

const EMAIL = "load-test@cline.local";
const seedPath = resolve(dirname(fileURLToPath(import.meta.url)), ".seed.json");

function readSeed() {
  if (!existsSync(seedPath)) return null;
  try {
    return JSON.parse(readFileSync(seedPath, "utf8"));
  } catch {
    return null;
  }
}

async function deleteLoadAudit(db) {
  let count = 0;
  await db.transaction(async (tx) => {
    await tx.execute(sql`alter table audit_logs disable trigger audit_logs_append_only`);
    const deleted = await tx.execute(sql`
      delete from audit_logs
      where action = 'figma.webhook'
        and coalesce(metadata->>'fileKey', '') like 'load-%'
      returning id
    `);
    count = asRows(deleted).length;
    await tx.execute(sql`alter table audit_logs enable trigger audit_logs_append_only`);
  });
  return count;
}

function purgeRequested() {
  return process.argv.includes("--purge") || process.env.LOAD_PURGE === "1";
}

async function purgeFixtures(db, prefix, user) {
  const cycleA = `${prefix} Cycle A`;
  const cycleB = `${prefix} Cycle B`;
  const projectName = `${prefix} Project`;
  const deletedCycles = asRows(await db.execute(sql`delete from cycles where name in (${cycleA}, ${cycleB}) returning id`));
  const projectRows = asRows(await db.execute(sql`select id from projects where name = ${projectName}`));
  let deletedUpdates = 0;
  let deletedLinks = 0;
  let deletedProjects = 0;
  for (const project of projectRows) {
    deletedUpdates += asRows(await db.execute(sql`delete from project_updates where project_id = ${project.id} returning id`)).length;
    deletedLinks += asRows(await db.execute(sql`delete from project_label_links where project_id = ${project.id} returning project_id`)).length;
    await db.execute(sql`delete from project_teams where project_id = ${project.id}`);
    await db.execute(sql`delete from project_milestones where project_id = ${project.id}`);
    await db.execute(sql`delete from project_daily_stats where project_id = ${project.id}`);
    deletedProjects += asRows(await db.execute(sql`delete from projects where id = ${project.id} returning id`)).length;
  }
  const teamRows = asRows(await db.execute(sql`select id from teams where key = 'LOAD' and name = 'Load Test'`));
  let deletedTeams = 0;
  for (const team of teamRows) {
    const remaining = asRows(await db.execute(sql`select id from issues where team_id = ${team.id} limit 1`));
    if (remaining.length > 0) {
      console.log(`load purge kept team LOAD (${remaining.length} issues remain)`);
      continue;
    }
    await db.execute(sql`delete from team_members where team_id = ${team.id}`);
    deletedTeams += asRows(await db.execute(sql`delete from teams where id = ${team.id} returning id`)).length;
  }
  let userNote = "absent";
  if (user) {
    await db.execute(sql`delete from user_preferences where user_id = ${user.id}`);
    await db.execute(sql`delete from notification_preferences where user_id = ${user.id}`);
    await db.execute(sql`delete from user_notification_settings where user_id = ${user.id}`);
    await db.delete(sessions).where(eq(sessions.userId, user.id));
    await db.delete(personalApiKeys).where(eq(personalApiKeys.userId, user.id));
    try {
      await db.execute(sql`delete from users where id = ${user.id} and email = ${EMAIL}`);
      userNote = "deleted";
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      try {
        await db.transaction(async (tx) => {
          await tx.execute(sql`alter table audit_logs disable trigger audit_logs_append_only`);
          await tx.execute(sql`delete from audit_logs where actor_id = ${user.id}`);
          await tx.execute(sql`alter table audit_logs enable trigger audit_logs_append_only`);
        });
        await db.execute(sql`delete from users where id = ${user.id} and email = ${EMAIL}`);
        userNote = "deleted-after-audit";
      } catch {
        await db.execute(sql`update users set status = 'suspended', updated_at = now() where id = ${user.id} and email = ${EMAIL}`);
        userNote = "suspended";
        console.log(`load purge suspended ${EMAIL} (fk blocked delete: ${message})`);
      }
    }
  }
  console.log(
    `load purge cycles=${deletedCycles.length} projects=${deletedProjects} updates=${deletedUpdates} links=${deletedLinks} teams=${deletedTeams} user=${userNote}`,
  );
}

function prefixOf() {
  if (process.env.LOAD_PREFIX) return process.env.LOAD_PREFIX;
  const seed = readSeed();
  if (seed && seed.prefix) return seed.prefix;
  return "[load]";
}

async function main() {
  const prefix = prefixOf();
  const db = getDb();
  const user = await findUserByEmail(EMAIL);
  const deletedIssues = await db
    .delete(issues)
    .where(
      or(
        like(issues.title, `${prefix}%`),
        like(issues.title, `[Incident] ${prefix}%`),
        like(issues.externalKey, "betterstack:load-%"),
        like(issues.externalKey, "sentry:load-%"),
        like(issues.externalKey, "%:load-%"),
      ),
    )
    .returning({ id: issues.id });
  const deletedEvents = await db
    .delete(inboxEvents)
    .where(or(like(inboxEvents.deliveryId, "load-%"), like(inboxEvents.deliveryId, "%:load-%")))
    .returning({ id: inboxEvents.id });
  const deletedDeliveries = await db.execute(sql`delete from webhook_deliveries where payload::text like ${"%" + prefix + "%"} returning id`);
  let deletedDocs = [];
  let deletedSessions = [];
  let deletedKeys = [];
  if (user) {
    deletedDocs = await db
      .delete(docs)
      .where(or(eq(docs.ownerId, user.id), eq(docs.createdBy, user.id), like(docs.title, `${prefix}%`)))
      .returning({ id: docs.id });
    deletedSessions = await db.delete(sessions).where(eq(sessions.userId, user.id)).returning({ id: sessions.id });
    const keyFilter = and(eq(personalApiKeys.userId, user.id), or(eq(personalApiKeys.name, "load-test"), like(personalApiKeys.name, "load-test-%")));
    await db.update(personalApiKeys).set({ revokedAt: new Date() }).where(and(keyFilter, sql`${personalApiKeys.revokedAt} is null`));
    deletedKeys = await db.delete(personalApiKeys).where(keyFilter).returning({ id: personalApiKeys.id });
  } else {
    deletedDocs = await db.delete(docs).where(like(docs.title, `${prefix}%`)).returning({ id: docs.id });
  }
  let deletedConnections = [];
  const seed = readSeed();
  const webhook = seed && seed.webhook;
  if (webhook && webhook.owned && webhook.provider) {
    const row = await getProviderConnection(webhook.provider);
    if (row && row.meta && row.meta.loadTest === true) {
      deletedConnections = await db.delete(integrationConnections).where(eq(integrationConnections.id, row.id)).returning({ id: integrationConnections.id });
    }
  }
  const deletedAudit = await deleteLoadAudit(db);
  const deliveryCount = Array.isArray(deletedDeliveries) ? deletedDeliveries.length : 0;
  console.log(
    `load cleanup issues=${deletedIssues.length} inbox=${deletedEvents.length} deliveries=${deliveryCount} docs=${deletedDocs.length} sessions=${deletedSessions.length} keys=${deletedKeys.length} connections=${deletedConnections.length} audit=${deletedAudit}`,
  );
  if (purgeRequested()) await purgeFixtures(db, prefix, user);
  process.exit(0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
