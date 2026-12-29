import assert from "node:assert/strict";
import test from "node:test";
import { FOLDER_NOT_EMPTY_MESSAGE, runFolderDelete, type FolderDeleteIO } from "./folder-delete.js";

type Folder = { id: string; name: string; parentId: string | null };
type Doc = { id: string; folderId: string | null };
type Mem = { folders: Folder[]; docs: Doc[]; removed: string[] };

/**
 * Models the product foreign keys used by deleteFolder:
 * folders.parent_id ON DELETE CASCADE, docs.folder_id ON DELETE SET NULL.
 */
function memoryIo(mem: Mem): FolderDeleteIO {
  return {
    async load(id) {
      const folder = mem.folders.find((item) => item.id === id) ?? null;
      if (!folder) return { folder: null, childFolderIds: [], childDocIds: [] };
      return {
        folder: { id: folder.id, name: folder.name },
        childFolderIds: mem.folders.filter((item) => item.parentId === id).map((item) => item.id),
        childDocIds: mem.docs.filter((item) => item.folderId === id).map((item) => item.id),
      };
    },
    async remove(id) {
      mem.removed.push(id);
      const drop = new Set<string>();
      const stack = [id];
      while (stack.length > 0) {
        const current = stack.pop();
        if (!current || drop.has(current)) continue;
        drop.add(current);
        for (const folder of mem.folders) {
          if (folder.parentId === current) stack.push(folder.id);
        }
      }
      mem.folders = mem.folders.filter((folder) => !drop.has(folder.id));
      for (const doc of mem.docs) {
        if (doc.folderId && drop.has(doc.folderId)) doc.folderId = null;
      }
    },
  };
}

function snapshot(mem: Mem) {
  return {
    folders: mem.folders.map((folder) => ({ ...folder })),
    docs: mem.docs.map((doc) => ({ ...doc })),
    removed: [...mem.removed],
  };
}

test("deleteFolder removes an empty folder", async () => {
  const mem: Mem = { folders: [{ id: "folder", name: "Scratch", parentId: null }], docs: [], removed: [] };
  const removed = await runFolderDelete(memoryIo(mem), "folder", false);
  assert.deepEqual(removed, { id: "folder", name: "Scratch" });
  assert.deepEqual(mem.folders, []);
  assert.deepEqual(mem.removed, ["folder"]);
});

test("deleteFolder refuses a folder that contains a document and leaves it in place", async () => {
  const mem: Mem = {
    folders: [{ id: "folder", name: "Scratch", parentId: null }],
    docs: [{ id: "doc", folderId: "folder" }],
    removed: [],
  };
  const before = snapshot(mem);
  await assert.rejects(runFolderDelete(memoryIo(mem), "folder", false), { message: FOLDER_NOT_EMPTY_MESSAGE });
  assert.deepEqual(snapshot(mem), before);
});

test("deleteFolder refuses a folder that contains a subfolder and leaves it in place", async () => {
  const mem: Mem = {
    folders: [
      { id: "folder", name: "Scratch", parentId: null },
      { id: "child", name: "Nested", parentId: "folder" },
    ],
    docs: [{ id: "doc", folderId: "child" }],
    removed: [],
  };
  const before = snapshot(mem);
  await assert.rejects(runFolderDelete(memoryIo(mem), "folder", false), { message: FOLDER_NOT_EMPTY_MESSAGE });
  assert.deepEqual(snapshot(mem), before);
});

test("deleteFolder with force removes a folder that contains documents and unfiles them", async () => {
  const mem: Mem = {
    folders: [{ id: "folder", name: "Scratch", parentId: null }],
    docs: [
      { id: "doc", folderId: "folder" },
      { id: "other", folderId: "elsewhere" },
    ],
    removed: [],
  };
  const removed = await runFolderDelete(memoryIo(mem), "folder", true);
  assert.deepEqual(removed, { id: "folder", name: "Scratch" });
  assert.deepEqual(mem.folders, []);
  assert.deepEqual(mem.docs, [
    { id: "doc", folderId: null },
    { id: "other", folderId: "elsewhere" },
  ]);
});

test("deleteFolder with force removes a folder and its subfolders and unfiles their documents", async () => {
  const mem: Mem = {
    folders: [
      { id: "folder", name: "Scratch", parentId: null },
      { id: "child", name: "Nested", parentId: "folder" },
      { id: "keep", name: "Keep", parentId: null },
    ],
    docs: [
      { id: "in-child", folderId: "child" },
      { id: "in-root", folderId: "folder" },
      { id: "kept", folderId: "keep" },
    ],
    removed: [],
  };
  const removed = await runFolderDelete(memoryIo(mem), "folder", true);
  assert.deepEqual(removed, { id: "folder", name: "Scratch" });
  assert.deepEqual(mem.folders, [{ id: "keep", name: "Keep", parentId: null }]);
  assert.deepEqual(mem.docs, [
    { id: "in-child", folderId: null },
    { id: "in-root", folderId: null },
    { id: "kept", folderId: "keep" },
  ]);
});

test("deleteFolder removes a folder whose documents were unfiled", async () => {
  const mem: Mem = {
    folders: [{ id: "folder", name: "MCP doc tool test", parentId: null }],
    docs: [{ id: "old", folderId: null }],
    removed: [],
  };
  const removed = await runFolderDelete(memoryIo(mem), "folder", false);
  assert.deepEqual(removed, { id: "folder", name: "MCP doc tool test" });
  assert.deepEqual(mem.docs, [{ id: "old", folderId: null }]);
});

test("a loader that skips non-page documents lets an otherwise empty folder delete", async () => {
  const mem: Mem = {
    folders: [{ id: "folder", name: "MCP doc tool test folder", parentId: null }],
    docs: [],
    removed: [],
  };
  const removed = await runFolderDelete(
    {
      async load(id) {
        const loaded = await memoryIo(mem).load(id);
        return loaded;
      },
      remove: (id) => memoryIo(mem).remove(id),
    },
    "folder",
    false,
  );
  assert.deepEqual(removed, { id: "folder", name: "MCP doc tool test folder" });
  assert.deepEqual(mem.folders, []);
});

test("deleteFolder reports a missing folder and does not delete anything", async () => {
  const mem: Mem = { folders: [{ id: "folder", name: "Scratch", parentId: null }], docs: [], removed: [] };
  const before = snapshot(mem);
  const removed = await runFolderDelete(memoryIo(mem), "missing", false);
  assert.equal(removed, null);
  assert.deepEqual(snapshot(mem), before);
});
