import type { RbacRole } from "@cline/config";
import type { DocRecord, FolderRecord } from "../view.js";

type Grant = { docId: string | null; folderId: string | null; role: RbacRole };

/**
 * Page visibility. Document grants win, including ancestors. A restricted document stops the walk.
 * Folder grants then start at the document's own folder, not an ancestor's folder.
 * The SQL function `effective_doc_role` must keep this order.
 */
export function roleFromMemory(docId: string, isAdmin: boolean, docById: Map<string, DocRecord>, folderById: Map<string, FolderRecord>, grants: Grant[]): RbacRole | null {
  if (isAdmin) return "owner";
  const doc = docById.get(docId);
  if (!doc || (doc.kind !== "page" && doc.kind !== "issue_description")) return null;
  let current: DocRecord | undefined = doc;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    const grant = grants.find((item) => item.docId === current?.id);
    if (grant) return grant.role;
    if (current.restricted) return null;
    current = current.parentId ? docById.get(current.parentId) : undefined;
    if (!current) break;
  }
  const start = docById.get(docId);
  let folderId = start?.folderId ?? null;
  const seenFolders = new Set<string>();
  while (folderId && !seenFolders.has(folderId)) {
    seenFolders.add(folderId);
    const grant = grants.find((item) => item.folderId === folderId);
    if (grant) return grant.role;
    const folder = folderById.get(folderId);
    if (!folder) break;
    if (folder.restricted) return null;
    folderId = folder.parentId;
  }
  return "editor";
}
