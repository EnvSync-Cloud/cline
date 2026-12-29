import { and, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { publishWorkspace } from "../hooks.js";
import { docs, folders } from "../schema/index.js";

export const FOLDER_NOT_EMPTY_MESSAGE =
  "Folder is not empty. Pass force to delete it and its subfolders. Documents are kept and removed from the folder.";

export type FolderDeleteLoad = {
  folder: { id: string; name: string } | null;
  /** Direct child folders. A nested folder counts as non-empty even when it has no documents. */
  childFolderIds: readonly string[];
  /** Documents whose folder_id is this folder. Nested pages live in the same folder. */
  childDocIds: readonly string[];
};

export type FolderDeleteIO = {
  load(id: string): Promise<FolderDeleteLoad>;
  remove(id: string): Promise<void>;
};

export type FolderDeleteDecision =
  | { action: "missing" }
  | { action: "refuse"; message: string }
  | { action: "delete" };

export function evaluateFolderDelete(input: FolderDeleteLoad & { force: boolean }): FolderDeleteDecision {
  if (!input.folder) return { action: "missing" };
  const nonempty = input.childFolderIds.length > 0 || input.childDocIds.length > 0;
  if (nonempty && !input.force) return { action: "refuse", message: FOLDER_NOT_EMPTY_MESSAGE };
  return { action: "delete" };
}

/** Refuse a non-empty folder unless force is set, then call `remove` once. A refusal does not call `remove`. */
export async function runFolderDelete(io: FolderDeleteIO, id: string, force: boolean): Promise<{ id: string; name: string } | null> {
  const loaded = await io.load(id);
  const decision = evaluateFolderDelete({ ...loaded, force });
  if (decision.action === "missing") return null;
  if (decision.action === "refuse") throw new Error(decision.message);
  if (!loaded.folder) return null;
  await io.remove(id);
  return loaded.folder;
}

/**
 * Delete a folder row.
 * Subfolders follow folders.parent_id ON DELETE CASCADE.
 * Documents stay; docs.folder_id is ON DELETE SET NULL, including documents in removed subfolders.
 */
export async function deleteFolder(id: string, options?: { force?: boolean }): Promise<{ id: string; name: string } | null> {
  const db = getDb();
  const removed = await db.transaction(async (tx) =>
    runFolderDelete(
      {
        async load(folderId) {
          const [folder] = await tx.select({ id: folders.id, name: folders.name }).from(folders).where(eq(folders.id, folderId)).limit(1);
          if (!folder) return { folder: null, childFolderIds: [], childDocIds: [] };
          const childFolders = await tx.select({ id: folders.id }).from(folders).where(eq(folders.parentId, folderId));
          // Issue descriptions are not sidebar pages. There is no soft-delete column;
          // a page that was removed or unfiled no longer has this folder_id.
          const childDocs = await tx.select({ id: docs.id }).from(docs).where(and(eq(docs.folderId, folderId), eq(docs.kind, "page")));
          return {
            folder,
            childFolderIds: childFolders.map((row) => row.id),
            childDocIds: childDocs.map((row) => row.id),
          };
        },
        async remove(folderId) {
          await tx.delete(folders).where(eq(folders.id, folderId));
        },
      },
      id,
      options?.force === true,
    ),
  );
  if (removed) void publishWorkspace({ type: "doc.moved", id: removed.id });
  return removed;
}
