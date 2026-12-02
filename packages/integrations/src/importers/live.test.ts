import assert from "node:assert/strict";
import test from "node:test";
import { parseJiraExport } from "./jira.js";
import { fetchJiraAt, jiraOrigin } from "./jira-live.js";
import { parseLinearExport } from "./linear.js";
import { fetchLinearWorkspace, shapeLinearIssue } from "./linear-live.js";

const TOKEN = "super-secret-token";
const sleep = async () => undefined;

function jsonResponse(status: number, body: unknown, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers });
}

test("jira site URL rejects embedded credentials", async () => {
  await assert.rejects(() => jiraOrigin("https://user:pass@evil.example"), /credentials/i);
});

test("jira live fetch paginates, retries 429, and does not echo the token", async () => {
  const calls: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push(url);
    const header = new Headers(init?.headers).get("authorization") ?? "";
    assert.equal(header, `Basic ${Buffer.from(`ada@example.com:${TOKEN}`).toString("base64")}`);
    assert.equal(url.includes(TOKEN), false);
    if (url.includes("/project/search")) {
      return jsonResponse(200, { values: [{ id: "100", key: "ENG", name: "Eng" }], isLast: true });
    }
    if (url.includes("/rest/api/3/search?")) {
      if (calls.filter((item) => item.includes("/rest/api/3/search?")).length === 1) {
        return jsonResponse(429, { error: TOKEN }, { "retry-after": "0" });
      }
      return jsonResponse(200, {
        total: 1,
        issues: [{ id: "1", key: "ENG-1", fields: { summary: "Ship it", project: { id: "100", key: "ENG", name: "Eng" }, status: { name: "Done", statusCategory: { key: "done" } }, comment: { comments: [{ id: "c1", body: "noted", author: { displayName: "Ada", emailAddress: "ada@example.com" } }] } } }],
      });
    }
    return jsonResponse(500, { token: TOKEN });
  };
  const payload = await fetchJiraAt("https://acme.atlassian.net", { siteUrl: "https://acme.atlassian.net", email: "ada@example.com", apiToken: TOKEN }, { fetchImpl, sleep });
  const doc = parseJiraExport(JSON.stringify(payload));
  assert.equal(doc.issues.length, 1);
  assert.equal(doc.issues[0]?.title, "Ship it");
  assert.equal(doc.projects.length, 1);
  assert.equal(doc.comments.length, 1);
  assert.equal(JSON.stringify(doc).includes(TOKEN), false);
  await assert.rejects(
    () => fetchJiraAt("https://acme.atlassian.net", { siteUrl: "https://acme.atlassian.net", email: "ada@example.com", apiToken: TOKEN }, {
      sleep,
      fetchImpl: async () => {
        throw new Error(`socket down ${TOKEN}`);
      },
    }),
    (error: unknown) => {
      assert.match(error instanceof Error ? error.message : "", /socket down/);
      assert.equal(String(error).includes(TOKEN), false);
      return true;
    },
  );
});

test("jira falls back to the nextPageToken search when classic search is gone", async () => {
  const fetchImpl: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("/project/search")) return jsonResponse(200, { values: [], isLast: true });
    if (url.includes("/rest/api/3/search?")) return jsonResponse(410, { message: "gone" });
    if (url.includes("/search/jql") && !url.includes("nextPageToken")) {
      return jsonResponse(200, { issues: [{ id: "9", key: "ENG-9", fields: { summary: "Page 1", project: { id: "100", key: "ENG" } } }], nextPageToken: "cursor-1", isLast: false });
    }
    assert.match(url, /nextPageToken=cursor-1/);
    return jsonResponse(200, { issues: [{ id: "10", key: "ENG-10", fields: { summary: "Page 2", project: { id: "100", key: "ENG" } } }], isLast: true });
  };
  const payload = await fetchJiraAt("https://acme.atlassian.net", { siteUrl: "https://acme.atlassian.net", email: "ada@example.com", apiToken: TOKEN }, { fetchImpl, sleep });
  assert.deepEqual(payload.issues.map((issue) => (issue as { key: string }).key), ["ENG-9", "ENG-10"]);
});

test("linear graphql pages map into the file importer shape", async () => {
  const seen = new Set<string>();
  const fetchImpl: typeof fetch = async (input, init) => {
    assert.equal(String(input), "https://api.linear.app/graphql");
    assert.equal(new Headers(init?.headers).get("authorization"), TOKEN);
    const payload = JSON.parse(String(init?.body)) as { query: string; variables: { after: string | null } };
    assert.equal(JSON.stringify(payload).includes(TOKEN), false);
    const after = payload.variables.after;
    if (payload.query.includes("teams(")) return jsonResponse(200, { data: { teams: { nodes: [{ id: "t1", name: "Eng", key: "ENG" }], pageInfo: { hasNextPage: false } } } });
    if (payload.query.includes("projects(")) {
      return jsonResponse(200, { data: { projects: { nodes: [{ id: "p1", name: "App", state: "started", teams: { nodes: [{ id: "t1" }] }, projectMilestones: { nodes: [{ id: "m1", name: "Beta" }] } }], pageInfo: { hasNextPage: false } } } });
    }
    if (!after) {
      seen.add("page1");
      return jsonResponse(200, {
        data: {
          issues: {
            nodes: [{ id: "i1", identifier: "ENG-1", title: "First", priority: 1, team: { id: "t1", name: "Eng", key: "ENG" }, labels: { nodes: [{ name: "Bug" }] }, comments: { nodes: [{ id: "c1", body: "hello", user: { email: "ada@example.com", displayName: "Ada" } }] } }],
            pageInfo: { hasNextPage: true, endCursor: "cursor-1" },
          },
        },
      });
    }
    assert.equal(after, "cursor-1");
    return jsonResponse(200, { data: { issues: { nodes: [{ id: "i2", identifier: "ENG-2", title: "Second", team: { id: "t1", key: "ENG", name: "Eng" } }], pageInfo: { hasNextPage: false } } } });
  };
  const payload = await fetchLinearWorkspace({ apiKey: TOKEN }, { fetchImpl, sleep });
  const shaped = shapeLinearIssue({ id: "i1", title: "First", labels: { nodes: [{ name: "Bug" }] }, comments: { nodes: [] } });
  assert.deepEqual(shaped.labels, [{ name: "Bug" }]);
  const doc = parseLinearExport(JSON.stringify(payload));
  assert.equal(doc.issues.length, 2);
  assert.equal(doc.comments.length, 1);
  assert.equal(doc.comments[0]?.email, "ada@example.com");
  assert.equal(doc.projects[0]?.name, "App");
  assert.equal(doc.milestones.length, 1);
  assert.equal(doc.labels.some((label) => label.name === "Bug"), true);
  assert.equal(JSON.stringify(doc).includes(TOKEN), false);
});
