import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { runWithActor, type McpActor } from "./actor.js";
import { registerDocTools } from "./doc-tools.js";
import { ADMIN_TOOLS, assertToolScope } from "./scopes.js";

type Schema = {
  properties?: Record<string, { type?: string; description?: string }>;
  required?: string[];
};

type ListedTool = {
  name: string;
  description?: string;
  inputSchema: Schema;
};

const member: McpActor = {
  id: "00000000-0000-4000-8000-000000000010",
  email: "member@example.com",
  role: "member",
  status: "active",
  scopes: null,
};

const admin: McpActor = {
  id: "00000000-0000-4000-8000-000000000011",
  email: "admin@example.com",
  role: "admin",
  status: "active",
  scopes: null,
};

async function withDocClient(run: (client: Client) => Promise<void>, removeFolder?: Parameters<typeof registerDocTools>[1]) {
  const server = new McpServer({ name: "cline-test", version: "0.0.0" });
  registerDocTools(server, removeFolder);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "cline-test", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    await run(client);
  } finally {
    await client.close();
    await server.close();
  }
}

function textOf(result: unknown): string {
  if (!result || typeof result !== "object" || !("content" in result)) return "";
  const content = result.content;
  if (!Array.isArray(content)) return "";
  for (const item of content) {
    if (!item || typeof item !== "object" || !("type" in item) || item.type !== "text") continue;
    return "text" in item && typeof item.text === "string" ? item.text : "";
  }
  return "";
}

function isToolError(result: unknown): boolean {
  return Boolean(result && typeof result === "object" && "isError" in result && result.isError === true);
}

function toolMap(tools: ListedTool[]) {
  return new Map(tools.map((tool) => [tool.name, tool]));
}

test("doc tools advertise every field their handlers accept", async () => {
  await withDocClient(async (client) => {
    const listed = await client.listTools();
    const tools = toolMap(listed.tools as ListedTool[]);
    const expectFields = (name: string, fields: string[], required: string[]) => {
      const tool = tools.get(name);
      assert.ok(tool, `${name} is registered`);
      const properties = tool.inputSchema.properties ?? {};
      assert.deepEqual(Object.keys(properties).sort(), [...fields].sort(), name);
      for (const field of fields) {
        assert.equal(typeof properties[field]?.description, "string", `${name}.${field} description`);
        assert.ok((properties[field]?.description ?? "").length > 0, `${name}.${field} description`);
      }
      assert.deepEqual([...(tool.inputSchema.required ?? [])].sort(), [...required].sort(), `${name} required`);
    };

    expectFields("list_docs", [], []);
    expectFields("get_doc", ["id"], ["id"]);
    expectFields("create_doc", ["title", "plainText", "teamId", "projectId", "folderId", "parentId", "icon"], ["title"]);
    expectFields("update_doc", ["id", "title", "plainText", "icon", "teamId", "projectId", "folderId", "rank"], ["id"]);
    expectFields("delete_doc", ["id"], ["id"]);
    expectFields("create_folder", ["name", "parentId"], ["name"]);
    expectFields("delete_folder", ["id", "force"], ["id"]);

    const create = tools.get("create_doc");
    assert.match(create?.description ?? "", /plainText/);
    assert.equal(create?.inputSchema.properties?.plainText?.type, "string");
    assert.match(create?.inputSchema.properties?.plainText?.description ?? "", /body/i);
    const update = tools.get("update_doc");
    assert.equal(update?.inputSchema.properties?.plainText?.type, "string");
    assert.match(tools.get("delete_folder")?.description ?? "", /force/);
    assert.match(tools.get("delete_folder")?.description ?? "", /subfolders/);
  });
});

test("delete_folder uses the same admin scope gate as delete_doc", () => {
  assert.equal(ADMIN_TOOLS.has("delete_doc"), true);
  assert.equal(ADMIN_TOOLS.has("delete_folder"), true);
  const writeKey: McpActor = { ...admin, scopes: ["write"] };
  assert.throws(() => runWithActor(writeKey, () => assertToolScope("delete_folder")), /This API key cannot call that tool/);
  assert.throws(() => runWithActor(writeKey, () => assertToolScope("delete_doc")), /This API key cannot call that tool/);
  const agent: McpActor = { ...admin, isAgent: true, scopes: ["admin"] };
  assert.throws(() => runWithActor(agent, () => assertToolScope("delete_folder")), /This agent cannot call that tool/);
  assert.doesNotThrow(() => runWithActor(admin, () => assertToolScope("delete_folder")));
  assert.doesNotThrow(() => runWithActor({ ...admin, scopes: ["admin"] }, () => assertToolScope("delete_folder")));
});

test("delete_folder refuses a member of this workspace", async () => {
  await withDocClient(async (client) => {
    const result = await runWithActor(member, () =>
      client.callTool({ name: "delete_folder", arguments: { id: "00000000-0000-4000-8000-0000000000aa" } }),
    );
    assert.equal(isToolError(result), true);
    assert.match(textOf(result), /Only an admin can do that/);
  });
});

test("delete_folder refuses a member even when the API key scope is admin", async () => {
  const scoped: McpActor = { ...member, scopes: ["admin"] };
  await withDocClient(async (client) => {
    const result = await runWithActor(scoped, () =>
      client.callTool({ name: "delete_folder", arguments: { id: "00000000-0000-4000-8000-0000000000aa" } }),
    );
    assert.equal(isToolError(result), true);
    assert.match(textOf(result), /Only an admin can do that/);
  });
});

test("delete_folder without an id is a validation error", async () => {
  await withDocClient(async (client) => {
    const result = await client.callTool({ name: "delete_folder", arguments: {} });
    assert.equal(isToolError(result), true);
    assert.match(textOf(result), /delete_folder/);
    assert.match(textOf(result), /id/i);
  });
});

test("delete_folder reports a folder id that does not exist", async () => {
  let calls = 0;
  await withDocClient(
    async (client) => {
      const result = await runWithActor(admin, () =>
        client.callTool({ name: "delete_folder", arguments: { id: "00000000-0000-4000-8000-0000000000aa" } }),
      );
      assert.equal(isToolError(result), true);
      assert.match(textOf(result), /Folder not found/);
      assert.equal(calls, 1);
    },
    async () => {
      calls += 1;
      return null;
    },
  );
});

test("delete_folder surfaces a non-empty refusal", async () => {
  const folderId = "00000000-0000-4000-8000-0000000000bb";
  await withDocClient(
    async (client) => {
      const result = await runWithActor(admin, () => client.callTool({ name: "delete_folder", arguments: { id: folderId } }));
      assert.equal(isToolError(result), true);
      assert.match(textOf(result), /Folder is not empty/);
      assert.match(textOf(result), /force/);
    },
    async () => {
      throw new Error("Folder is not empty. Pass force to delete it and its subfolders. Documents are kept and removed from the folder.");
    },
  );
});
