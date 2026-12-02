import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { docs, findUserByEmail, getDb, inboxEvents, issues, personalApiKeys, sessions } from "../../packages/db/dist/index.js";

const require = createRequire(new URL("../../packages/db/package.json", import.meta.url));
const { and, eq, like, or, sql } = require("drizzle-orm");

const EMAIL = "load-test@cline.local";
const seedPath = resolve(dirname(fileURLToPath(import.meta.url)), ".seed.json");

function prefixOf() {
  if (process.env.LOAD_PREFIX) return process.env.LOAD_PREFIX;
  if (existsSync(seedPath)) {
    try {
      const seed = JSON.parse(readFileSync(seedPath, "utf8"));
      if (seed.prefix) return seed.prefix;
    } catch {
      /* fall through */
    }
  }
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
    deletedKeys = await db
      .delete(personalApiKeys)
      .where(and(eq(personalApiKeys.userId, user.id), eq(personalApiKeys.name, "load-test")))
      .returning({ id: personalApiKeys.id });
  } else {
    deletedDocs = await db.delete(docs).where(like(docs.title, `${prefix}%`)).returning({ id: docs.id });
  }
  const deliveryCount = Array.isArray(deletedDeliveries) ? deletedDeliveries.length : 0;
  console.log(
    `load cleanup issues=${deletedIssues.length} inbox=${deletedEvents.length} deliveries=${deliveryCount} docs=${deletedDocs.length} sessions=${deletedSessions.length} keys=${deletedKeys.length}`,
  );
  process.exit(0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
