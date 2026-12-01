import { desc, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { docComments, users } from "../schema/index.js";
import type { DocCommentRecord } from "../view.js";

export async function listDocComments(docId: string): Promise<DocCommentRecord[]> {
  const rows = await getDb()
    .select({
      id: docComments.id,
      docId: docComments.docId,
      blockId: docComments.blockId,
      authorId: docComments.authorId,
      authorName: users.name,
      body: docComments.body,
      resolvedAt: docComments.resolvedAt,
      createdAt: docComments.createdAt,
    })
    .from(docComments)
    .leftJoin(users, eq(docComments.authorId, users.id))
    .where(eq(docComments.docId, docId))
    .orderBy(desc(docComments.createdAt));
  return rows.map((row) => ({
    ...row,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function createDocComment(input: { docId: string; blockId: string; body: string; authorId: string }) {
  const [row] = await getDb()
    .insert(docComments)
    .values({
      docId: input.docId,
      blockId: input.blockId,
      body: input.body,
      authorId: input.authorId,
    })
    .returning({ id: docComments.id });
  if (!row) throw new Error("Failed to create the comment");
  return row.id;
}

export async function resolveDocComment(id: string, resolved: boolean) {
  await getDb()
    .update(docComments)
    .set({ resolvedAt: resolved ? new Date() : null, updatedAt: new Date() })
    .where(eq(docComments.id, id));
}
