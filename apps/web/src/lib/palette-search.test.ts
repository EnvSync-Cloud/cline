import assert from "node:assert/strict";
import test from "node:test";
import { buildPalette, formatSearchTime, nextPaletteFilter, paletteStatus, searchHitHref, stopFilterPillEnter, type PaletteCommand, type PaletteHit } from "./palette-search.js";

const commands: PaletteCommand[] = [
  { id: "create-project", label: "Create project", group: "Create" },
  { id: "jump-projects", label: "Projects", group: "Jump to", href: "/projects" },
  { id: "jump-docs", label: "Docs", group: "Jump to", href: "/docs" },
  { id: "settings", label: "Settings", group: "Commands", href: "/settings" },
];

const hits: PaletteHit[] = [
  { id: "i1", title: "PRD 32 checklist", snippet: "open questions", kind: "issue", key: "CLN-32", status: "In Progress", priority: "high" },
  { id: "d1", title: "PRD 32", snippet: "launch notes", kind: "doc", folder: "Plans / Product", updatedAt: "2026-12-29T15:00:00.000Z" },
];

function names(query: string, filter: "all" | "issues" | "docs" = "all") {
  return buildPalette({
    query,
    filter,
    commands,
    hits,
    catalog: [{ id: "p1", title: "Project Atlas", kind: "project", href: "/projects/p1" }],
  }).groups.map((group) => group.name);
}

test("an empty query keeps commands and does not bury them under search groups", () => {
  const groups = names("");
  assert.deepEqual(groups, ["Create", "Jump to", "Commands"]);
  assert.equal(groups.includes("Issues"), false);
  const rows = buildPalette({ query: "", filter: "issues", commands, hits, catalog: [] }).groups.flatMap((group) => group.entries);
  assert.equal(rows.some((row) => row.id === "issue-i1"), false);
});

test("search groups lead, and issues stay ahead of catalog and jump targets", () => {
  const groups = names("pr");
  assert.ok(groups.indexOf("Issues") < groups.indexOf("Docs"));
  assert.ok(groups.indexOf("Docs") < groups.indexOf("Jump to"));
  assert.ok(groups.indexOf("Jump to") < groups.indexOf("Projects"));
  assert.ok(groups.includes("Create"));
  const issue = buildPalette({ query: "pr", filter: "all", commands, hits, catalog: [] }).groups.flatMap((group) => group.entries).find((row) => row.id === "issue-i1");
  assert.equal(issue?.href, "/issues/CLN-32");
  assert.equal(issue?.hint, "CLN-32");
  assert.equal(issue?.meta, "In Progress · High");
  assert.equal(issue?.snippet, "open questions");
  const doc = buildPalette({ query: "pr", filter: "all", commands, hits, catalog: [] }).groups.flatMap((group) => group.entries).find((row) => row.id === "doc-d1");
  assert.equal(doc?.href, "/docs/d1");
  assert.match(doc?.snippet ?? "", /Plans \/ Product/);
  assert.match(doc?.snippet ?? "", /launch notes/);
  assert.equal(doc?.meta, "Dec 29, 2026");
});

test("filter pills keep one kind without dropping a matching command", () => {
  const issues = buildPalette({ query: "pr", filter: "issues", commands, hits, catalog: [{ id: "p1", title: "Project", kind: "project", href: "/projects/p1" }] });
  const issueRows = issues.groups.flatMap((group) => group.entries);
  assert.equal(issueRows.some((row) => row.source === "doc"), false);
  assert.equal(issueRows.some((row) => row.source === "catalog"), false);
  assert.equal(issueRows.some((row) => row.id === "issue-i1"), true);
  assert.equal(issueRows.some((row) => row.id === "create-project"), true);
  const docs = buildPalette({ query: "doc", filter: "docs", commands, hits, catalog: [] }).groups.flatMap((group) => group.entries);
  assert.equal(docs.some((row) => row.source === "issue"), false);
  assert.equal(docs.some((row) => row.id === "doc-d1"), true);
  assert.equal(docs.some((row) => row.id === "jump-docs"), true);
});

test("issue links use the issue route and filter keys move", () => {
  assert.equal(searchHitHref({ kind: "issue", id: "uuid", key: "CLN-12" }), "/issues/CLN-12");
  assert.equal(searchHitHref({ kind: "issue", id: "uuid", key: null }), "/issues/uuid");
  assert.equal(searchHitHref({ kind: "doc", id: "doc 1" }), "/docs/doc%201");
  assert.equal(searchHitHref({ kind: "issue", id: "uuid", key: "CLN-12" }).includes("?issue="), false);
  assert.equal(nextPaletteFilter("all", "ArrowRight"), "issues");
  assert.equal(nextPaletteFilter("issues", "ArrowRight"), "docs");
  assert.equal(nextPaletteFilter("docs", "ArrowLeft"), "issues");
  assert.equal(nextPaletteFilter("all", "End"), "docs");
  assert.equal(nextPaletteFilter("docs", "Home"), "all");
  assert.equal(nextPaletteFilter("all", "ArrowDown"), null);
  let stopped = false;
  stopFilterPillEnter({
    key: "Enter",
    stopPropagation() {
      stopped = true;
    },
  });
  assert.equal(stopped, true);
  stopped = false;
  stopFilterPillEnter({
    key: " ",
    stopPropagation() {
      stopped = true;
    },
  });
  assert.equal(stopped, false);
  assert.equal(paletteStatus({ searching: true, filter: "all", query: "pr" }), "Searching…");
  assert.equal(paletteStatus({ searching: false, filter: "issues", query: "pr" }), "No matching issues.");
  assert.equal(formatSearchTime("not-a-date"), "");
});
