import { desc, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { docComments, users } from "../schema/index.js";
import type { DocCommentRecord } from "../view.js";

const SEPARATOR = "\u001e";

export function packCommentBody(excerpt: string, body: string): string {
  const quote = excerpt.replaceAll(SEPARATOR, " ").trim().slice(0, 240);
  return `${SEPARATOR}${quote}${SEPARATOR}${body}`;
}

export function unpackCommentBody(raw: string): { excerpt: string; body: string } {
  if (!raw.startsWith(SEPARATOR)) return { excerpt: "", body: raw };
  const rest = raw.slice(SEPARATOR.length);
  const split = rest.indexOf(SEPARATOR);
  if (split < 0) return { excerpt: "", body: raw };
  return { excerpt: rest.slice(0, split), body: rest.slice(split + SEPARATOR.length) };
}

export async function listDocComments(docId: string): Promise<DocCommentRecord[]> {
  const rows = await getDb()
    .select({
      id: docComments.id,
      docId: docComments.docId,
      blockId: docComments.blockId,
      authorId: docComments.authorId,
      authorName: users.name,
      authorEmail: users.email,
      body: docComments.body,
      resolvedAt: docComments.resolvedAt,
      createdAt: docComments.createdAt,
    })
    .from(docComments)
    .leftJoin(users, eq(docComments.authorId, users.id))
    .where(eq(docComments.docId, docId))
    .orderBy(desc(docComments.createdAt));
  return rows.map((row) => {
    const unpacked = unpackCommentBody(row.body);
    return {
      ...row,
      excerpt: unpacked.excerpt,
      body: unpacked.body,
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

export async function createDocComment(input: { docId: string; blockId: string; body: string; authorId: string; excerpt?: string | null }) {
  const [row] = await getDb()
    .insert(docComments)
    .values({
      docId: input.docId,
      blockId: input.blockId,
      body: packCommentBody(input.excerpt ?? "", input.body),
      authorId: input.authorId,
    })
    .returning({ id: docComments.id });
  if (!row) throw new Error("Failed to create the comment");
  const { notifyMentions } = await import("./notifications.js");
  await notifyMentions({ body: input.body, actorId: input.authorId, docId: input.docId, eventId: `doc-comment:${row.id}` }).catch(() => undefined);
  return row.id;
}

export async function resolveDocComment(id: string, resolved: boolean) {
  await getDb()
    .update(docComments)
    .set({ resolvedAt: resolved ? new Date() : null, updatedAt: new Date() })
    .where(eq(docComments.id, id));
}
