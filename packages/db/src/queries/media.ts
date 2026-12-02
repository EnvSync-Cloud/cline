import { WORKSPACE_MEDIA_OWNER_ID } from "@cline/config";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "../client.js";
import { mediaLinks, mediaObjects, users } from "../schema/index.js";
import { snapshotStorage } from "./usage.js";

export type MediaLinkView = { entityType: string; entityId: string };
export type MediaView = {
  id: string;
  name: string;
  objectKey: string;
  mime: string;
  sizeBytes: number | null;
  ownerType: string;
  ownerId: string;
  uploadedBy: string | null;
  uploaderName: string | null;
  createdAt: string;
  deletedAt: string | null;
  links: MediaLinkView[];
  orphaned: boolean;
};

export async function findMediaById(id: string) {
  const rows = await getDb().select().from(mediaObjects).where(eq(mediaObjects.id, id)).limit(1);
  return rows[0] ?? null;
}

const LINK_REFRESH = [
  `INSERT INTO media_links (media_id, entity_type, entity_id)
   SELECT media_id, 'issue', issue_id FROM issue_resources WHERE media_id IS NOT NULL ON CONFLICT DO NOTHING`,
  `INSERT INTO media_links (media_id, entity_type, entity_id)
   SELECT media_id, 'emoji', id FROM custom_emojis ON CONFLICT DO NOTHING`,
  `INSERT INTO media_links (media_id, entity_type, entity_id)
   SELECT logo_media_id, 'workspace', '${WORKSPACE_MEDIA_OWNER_ID}'::uuid FROM workspace_settings WHERE logo_media_id IS NOT NULL ON CONFLICT DO NOTHING`,
  `INSERT INTO media_links (media_id, entity_type, entity_id)
   SELECT m.id, 'issue', i.id FROM issues i JOIN media_objects m ON position(m.id::text in i.description) > 0 ON CONFLICT DO NOTHING`,
  `INSERT INTO media_links (media_id, entity_type, entity_id)
   SELECT m.id, 'comment', c.id FROM issue_comments c JOIN media_objects m ON position(m.id::text in c.body) > 0 ON CONFLICT DO NOTHING`,
  `INSERT INTO media_links (media_id, entity_type, entity_id)
   SELECT m.id, 'doc', d.id FROM docs d JOIN media_objects m ON position(m.id::text in d.plain_text) > 0 ON CONFLICT DO NOTHING`,
  `INSERT INTO media_links (media_id, entity_type, entity_id)
   SELECT m.id, 'template', t.id FROM issue_templates t JOIN media_objects m ON position(m.id::text in t.body_md) > 0 ON CONFLICT DO NOTHING`,
  `INSERT INTO media_links (media_id, entity_type, entity_id)
   SELECT m.id, 'template', t.id FROM doc_templates t JOIN media_objects m ON position(m.id::text in t.plain_text) > 0 ON CONFLICT DO NOTHING`,
  `INSERT INTO media_links (media_id, entity_type, entity_id)
   SELECT m.id, 'comment', c.id FROM doc_comments c JOIN media_objects m ON position(m.id::text in c.body) > 0 ON CONFLICT DO NOTHING`,
];

export async function refreshMediaLinks() {
  const db = getDb();
  for (const statement of LINK_REFRESH) {
    await db.execute(sql.raw(statement));
  }
}

export async function listMedia(filters: { mime?: string; ownerType?: string; uploadedBy?: string; orphaned?: boolean; includeDeleted?: boolean } = {}): Promise<MediaView[]> {
  await refreshMediaLinks();
  const db = getDb();
  const rows = await db
    .select({
      media: mediaObjects,
      uploaderName: users.name,
      uploaderEmail: users.email,
    })
    .from(mediaObjects)
    .leftJoin(users, eq(users.id, mediaObjects.uploadedBy))
    .where(filters.includeDeleted ? undefined : isNull(mediaObjects.deletedAt))
    .orderBy(desc(mediaObjects.createdAt));
  const links = await db.select().from(mediaLinks);
  const byMedia = new Map<string, MediaLinkView[]>();
  for (const link of links) {
    const list = byMedia.get(link.mediaId) ?? [];
    list.push({ entityType: link.entityType, entityId: link.entityId });
    byMedia.set(link.mediaId, list);
  }
  return rows
    .map((row) => {
      const linked = byMedia.get(row.media.id) ?? [];
      const name = row.media.objectKey.split("/").pop() || row.media.objectKey;
      return {
        id: row.media.id,
        name,
        objectKey: row.media.objectKey,
        mime: row.media.mime || row.media.contentType,
        sizeBytes: row.media.sizeBytes ?? row.media.byteSize,
        ownerType: row.media.ownerType,
        ownerId: row.media.ownerId,
        uploadedBy: row.media.uploadedBy,
        uploaderName: row.uploaderName || row.uploaderEmail,
        createdAt: row.media.createdAt.toISOString(),
        deletedAt: row.media.deletedAt?.toISOString() ?? null,
        links: linked,
        orphaned: linked.length === 0,
      };
    })
    .filter((row) => {
      if (filters.ownerType && row.ownerType !== filters.ownerType) return false;
      if (filters.uploadedBy && row.uploadedBy !== filters.uploadedBy) return false;
      if (filters.orphaned && !row.orphaned) return false;
      if (filters.mime && !row.mime.startsWith(filters.mime)) return false;
      return true;
    });
}

export async function getMediaUsage(id: string): Promise<MediaLinkView[]> {
  const rows = await getDb().select().from(mediaLinks).where(eq(mediaLinks.mediaId, id));
  return rows.map((row) => ({ entityType: row.entityType, entityId: row.entityId }));
}

export async function markMediaDeleted(id: string) {
  const [row] = await getDb()
    .update(mediaObjects)
    .set({ deletedAt: new Date() })
    .where(and(eq(mediaObjects.id, id), isNull(mediaObjects.deletedAt)))
    .returning();
  if (row) void snapshotStorage().catch(() => undefined);
  return row ?? null;
}

export async function orphanedMediaIds() {
  await refreshMediaLinks();
  const rows = await getDb()
    .select({ id: mediaObjects.id, objectKey: mediaObjects.objectKey })
    .from(mediaObjects)
    .where(and(isNull(mediaObjects.deletedAt), sql`not exists (select 1 from media_links where media_links.media_id = ${mediaObjects.id})`));
  return rows;
}

export async function findMediaByKey(objectKey: string) {
  const rows = await getDb().select().from(mediaObjects).where(eq(mediaObjects.objectKey, objectKey)).limit(1);
  return rows[0] ?? null;
}
