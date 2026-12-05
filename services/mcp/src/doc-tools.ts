import { createFolder, createPage, deleteFolder, deletePage, getDocById, listDocsForMcp, updateDoc } from "@cline/db";
import { recordAudit } from "@cline/integrations";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { currentActor, requireAdmin } from "./actor.js";

const uuid = z.string().uuid();

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }],
  };
}

const createDocShape = {
  title: z.string().min(1).describe("Document title."),
  plainText: z.string().optional().describe("Document body as plain text or markdown. Written onto the document and into the editor Yjs snapshot."),
  teamId: uuid.nullable().optional().describe("Team id. Pass null to leave the document unassigned."),
  projectId: uuid.nullable().optional().describe("Project id. Pass null to leave the document unassigned."),
  folderId: uuid.nullable().optional().describe("Folder id. Pass null to leave the document at the workspace root."),
  parentId: uuid.nullable().optional().describe("Parent document id. Pass null for a top-level page."),
  icon: z.string().max(32).nullable().optional().describe("Emoji or icon key, at most 32 characters. Pass null to leave it unset."),
};

const updateDocShape = {
  id: uuid.describe("Document id."),
  title: z.string().min(1).optional().describe("New title."),
  plainText: z.string().optional().describe("Replacement document body as plain text or markdown. Replaces the editor Yjs snapshot."),
  icon: z.string().max(32).nullable().optional().describe("Emoji or icon key, at most 32 characters. Pass null to clear it."),
  teamId: uuid.nullable().optional().describe("Team id. Pass null to clear it."),
  projectId: uuid.nullable().optional().describe("Project id. Pass null to clear it."),
  folderId: uuid.nullable().optional().describe("Folder id. Pass null to move the document to the workspace root."),
  rank: z.string().min(1).max(64).optional().describe("Lexicographic rank among siblings."),
};

type RemoveFolder = typeof deleteFolder;

export function registerDocTools(server: McpServer, removeFolder: RemoveFolder = deleteFolder) {
  server.tool("list_docs", "List documents and issue descriptions.", {}, async () => {
    try {
      const rows = await listDocsForMcp();
      return jsonText(rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() })));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("get_doc", "Read a document title and extracted plain text.", { id: uuid.describe("Document id.") }, async ({ id }) => {
    try {
      const doc = await getDocById(id);
      if (!doc) return failure(new Error("Document not found"));
      return jsonText(doc);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "create_doc",
    "Create a document. Pass plainText to write the body into the editor (plain text or markdown). Pass teamId or projectId to file it with that team or project.",
    createDocShape,
    async ({ title, plainText, teamId, projectId, folderId, parentId, icon }) => {
      try {
        const actor = currentActor();
        let doc = await createPage({
          title,
          createdBy: actor.id,
          teamId: teamId ?? null,
          projectId: projectId ?? null,
          folderId: folderId ?? null,
          parentId: parentId ?? null,
          icon: icon ?? null,
        });
        if (plainText !== undefined) {
          const updated = await updateDoc({ id: doc.id, plainText, updatedBy: actor.id });
          if (updated) doc = updated;
        }
        await recordAudit({ actorId: actor.id, action: "doc.created", entityType: "doc", entityId: doc.id, metadata: { title: doc.title } });
        return jsonText(doc);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "update_doc",
    "Update a document title, body, icon, team, project, or folder. plainText replaces the editor body and its Yjs snapshot.",
    updateDocShape,
    async ({ id, title, plainText, icon, teamId, projectId, folderId, rank }) => {
      try {
        const actor = currentActor();
        const doc = await updateDoc({ id, title, plainText, icon, teamId, projectId, folderId, rank, updatedBy: actor.id });
        if (!doc) return failure(new Error("Document not found"));
        return jsonText(doc);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "delete_doc",
    "Delete a standalone document. Issue descriptions stay with their issues. Child documents must be moved first. Admin only.",
    { id: uuid.describe("Document id.") },
    async ({ id }) => {
      try {
        const actor = requireAdmin();
        const removed = await deletePage(id);
        if (!removed) return failure(new Error("Document not found"));
        await recordAudit({ actorId: actor.id, action: "doc.deleted", entityType: "doc", entityId: removed.id, metadata: { title: removed.title } });
        return jsonText(removed);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "create_folder",
    "Create a document folder.",
    {
      name: z.string().trim().min(1).max(80).describe("Folder name."),
      parentId: uuid.nullable().optional().describe("Parent folder id. Pass null to create a root folder."),
    },
    async ({ name, parentId }) => {
      try {
        const actor = currentActor();
        const folder = await createFolder({ name, parentId: parentId ?? null, createdBy: actor.id });
        await recordAudit({ actorId: actor.id, action: "folder.created", entityType: "folder", entityId: folder.id, metadata: { name: folder.name } });
        return jsonText(folder);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "delete_folder",
    "Delete a document folder. Admin only, same as delete_doc. An empty folder is deleted as-is. A folder that still contains documents or subfolders is refused unless force is true. With force, this folder and its subfolders are deleted. Documents are kept and unfiled.",
    {
      id: uuid.describe("Folder id."),
      force: z.boolean().optional().describe("Set true to delete a folder that still contains documents or subfolders. Subfolders are removed. Documents are kept and unfiled."),
    },
    async ({ id, force }) => {
      try {
        const actor = requireAdmin();
        const removed = await removeFolder(id, { force: force === true });
        if (!removed) return failure(new Error("Folder not found"));
        await recordAudit({
          actorId: actor.id,
          action: "folder.deleted",
          entityType: "folder",
          entityId: removed.id,
          metadata: { name: removed.name, force: force === true },
        });
        return jsonText(removed);
      } catch (error) {
        return failure(error);
      }
    },
  );
}
