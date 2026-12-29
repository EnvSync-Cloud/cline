import assert from "node:assert/strict";
import test from "node:test";
import { searchResultKey } from "@cline/cache";
import {
  canViewIssue,
  cleanSnippet,
  escapeLike,
  folderMatches,
  keyPlan,
  likePrefix,
  mergeDrafts,
  paradeFailure,
  rankScore,
  shapeHit,
  titlePrefixKind,
  type IssueAccess,
  type SearchDraft,
} from "./search-match.js";
import { docBm25Sql, docBodySql, docPrefixSql, issueBm25Sql, issueBodySql, issueLexicalSql, sqlText } from "./search-sql.js";
import { runSearch } from "./search.js";

const USER = "00000000-0000-4000-8000-0000000000aa";
const OTHER = "00000000-0000-4000-8000-0000000000bb";

function team(overrides: Partial<IssueAccess["team"]> & { visibility: NonNullable<IssueAccess["team"]>["visibility"] }): NonNullable<IssueAccess["team"]> {
  return { archived: false, member: false, parentMember: false, ...overrides };
}

test("title prefix matches PRD 3 against PRD 32 and a later word", () => {
  assert.equal(titlePrefixKind("PRD 32", "PRD 3"), "start");
  assert.equal(titlePrefixKind("PRD 3 — launch", "prd 3"), "start");
  assert.equal(titlePrefixKind("My PRD 32", "PRD 3"), "word");
  assert.equal(titlePrefixKind("PRD 32", "PRD 3"), "start");
  assert.equal(titlePrefixKind("Notes", "PRD 3"), null);
  assert.equal(titlePrefixKind("predesign", "redesign"), null);
  assert.equal(titlePrefixKind("My\tPRD 32", "PRD 3"), "word");
  assert.equal(titlePrefixKind("My\nPRD 32", "PRD 3"), "word");
  assert.equal(folderMatches("Product / Specs", "spec"), true);
  assert.equal(folderMatches("Product / Specs", "rod"), false);
});

test("key plan covers team keys, prefixes, and bare numbers", () => {
  assert.deepEqual(keyPlan("cln-12"), { keyPrefix: "CLN-12%", bareNumber: null, exact: { teamKey: "CLN", number: 12 } });
  assert.deepEqual(keyPlan("ENG-7"), { keyPrefix: "ENG-7%", bareNumber: null, exact: { teamKey: "ENG", number: 7 } });
  assert.deepEqual(keyPlan("12"), { keyPrefix: null, bareNumber: 12, exact: null });
  assert.deepEqual(keyPlan("ENG"), { keyPrefix: "ENG%", bareNumber: null, exact: null });
  assert.deepEqual(keyPlan("ENG-"), { keyPrefix: "ENG-%", bareNumber: null, exact: null });
  assert.deepEqual(keyPlan("PRD 3"), { keyPrefix: null, bareNumber: null, exact: null });
  assert.equal(keyPlan("0").bareNumber, null);
  assert.equal(keyPlan("2147483647").bareNumber, 2_147_483_647);
  assert.equal(keyPlan("99999999").bareNumber, 99_999_999);
  assert.equal(keyPlan("9999").bareNumber, 9999);
  assert.deepEqual(keyPlan("2147483648"), { keyPrefix: null, bareNumber: null, exact: null });
  assert.deepEqual(keyPlan("99999999999"), { keyPrefix: null, bareNumber: null, exact: null });
  assert.deepEqual(keyPlan("CLN-2147483648"), { keyPrefix: null, bareNumber: null, exact: null });
  assert.equal(keyPlan("CLN-2147483647").exact?.number, 2_147_483_647);
  assert.equal(likePrefix("100%_a"), "100\\%\\_a%");
  assert.equal(escapeLike("a\\b"), "a\\\\b");
});

test("ranking prefers an exact key, then a title prefix, over a body score", () => {
  const exact = rankScore({ title: "Something else", key: "CLN-12", folder: null, bm25: 0 }, "CLN-12");
  const prefixed = rankScore({ title: "Also else", key: "CLN-123", folder: null, bm25: 0 }, "CLN-12");
  const bare = rankScore({ title: "Bare", key: "ENG-12", folder: null, bm25: 0 }, "12");
  const notBare = rankScore({ title: "Longer", key: "ENG-120", folder: null, bm25: 0 }, "12");
  const title = rankScore({ title: "PRD 32", key: null, folder: null, bm25: 0 }, "PRD 3");
  const longerTitle = rankScore({ title: "PRD 3 launch notes and checklist", key: null, folder: null, bm25: 0 }, "PRD 3");
  const exactTitle = rankScore({ title: "PRD 3", key: null, folder: null, bm25: 0 }, "PRD 3");
  const body = rankScore({ title: "Notes", key: null, folder: "Random", bm25: 40 }, "PRD 3");
  assert.ok(exact > prefixed);
  assert.ok(bare > notBare);
  assert.equal(notBare, 0);
  assert.ok(exactTitle > title);
  assert.ok(title > longerTitle);
  assert.ok(title > body);
  assert.ok(folderMatches("Plans / PRD", "prd"));
  assert.ok(rankScore({ title: "Notes", key: null, folder: "Plans / PRD", bm25: 0 }, "prd") > body - 40);
  const globalNumber = rankScore({ title: "Fix login", key: "ENG-7", number: 100, folder: null, bm25: 0 }, "100");
  const displayOnly = rankScore({ title: "Fix login", key: "ENG-7", folder: null, bm25: 0 }, "100");
  const titleStart = rankScore({ title: "100 followup", key: "ENG-8", number: 8, folder: null, bm25: 0 }, "100");
  assert.equal(displayOnly, 0);
  assert.ok(globalNumber > titleStart);
  const doubled = rankScore({ title: "x", key: "ENG-100", number: 100, folder: null, bm25: 0 }, "100");
  const once = rankScore({ title: "x", key: "ENG-100", folder: null, bm25: 0 }, "100");
  assert.equal(doubled, once);
});

test("snippets keep the match and hits carry issue and doc metadata", () => {
  const text = `${"word ".repeat(40)}PRD 32 ships ${"tail ".repeat(40)}`;
  const snippet = cleanSnippet(`<b>PRD</b> 32 ships`, "prd");
  assert.match(snippet, /PRD 32/);
  assert.equal(snippet.includes("<b>"), false);
  const windowed = cleanSnippet(text, "PRD 32");
  assert.match(windowed, /^…/);
  assert.match(windowed, /PRD 32/);
  assert.ok(windowed.length < text.length);

  const hit = shapeHit(
    {
      id: "issue-1",
      title: "PRD 32",
      snippet: "see <b>PRD</b> 32",
      kind: "issue",
      bm25: 2,
      key: "CLN-32",
      status: "In Progress",
      priority: "high",
      folder: null,
      updatedAt: null,
    },
    "PRD",
  );
  assert.equal(hit.key, "CLN-32");
  assert.equal(hit.status, "In Progress");
  assert.equal(hit.priority, "high");
  assert.match(hit.snippet, /PRD 32/);
  assert.equal(hit.score > 0, true);

  const doc = shapeHit(
    {
      id: "doc-1",
      title: "PRD 32",
      snippet: "body",
      kind: "doc",
      bm25: 0,
      folder: "Product / Specs",
      updatedAt: "2026-12-29T00:00:00.000Z",
    },
    "PRD 3",
  );
  assert.equal(doc.folder, "Product / Specs");
  assert.equal(doc.updatedAt, "2026-12-29T00:00:00.000Z");
  assert.equal(doc.kind, "doc");
});

test("merge keeps the higher score and the snippet that contains the query", () => {
  const rows: SearchDraft[] = [
    { id: "1", title: "PRD 32", snippet: "", kind: "doc", bm25: 0, folder: "Plans", updatedAt: "2026-12-01T00:00:00.000Z" },
    { id: "1", title: "PRD 32", snippet: "the PRD 32 launch", kind: "doc", bm25: 6, folder: null, updatedAt: null },
    { id: "2", title: "Notes", snippet: "unrelated", kind: "doc", bm25: 1 },
  ];
  const hits = mergeDrafts(rows, "PRD 3", 10);
  assert.equal(hits[0]?.id, "1");
  assert.equal(hits[0]?.snippet.includes("PRD 32"), true);
  assert.equal(hits[0]?.folder, "Plans");
  assert.equal(hits[0]?.updatedAt, "2026-12-01T00:00:00.000Z");
  assert.equal(hits.filter((hit) => hit.id === "1").length, 1);
});

test("canViewIssue matches team visibility, membership, trash, and archive", () => {
  const member = "member" as const;
  const admin = "admin" as const;
  assert.equal(canViewIssue({ viewerRole: admin, trashed: true, team: null }), false);
  assert.equal(canViewIssue({ viewerRole: admin, trashed: false, team: team({ visibility: "private", archived: true }) }), true);
  assert.equal(canViewIssue({ viewerRole: member, trashed: false, team: null }), true);
  assert.equal(canViewIssue({ viewerRole: member, trashed: false, team: team({ visibility: "public" }) }), true);
  assert.equal(canViewIssue({ viewerRole: member, trashed: false, team: team({ visibility: "public", archived: true }) }), false);
  assert.equal(canViewIssue({ viewerRole: member, trashed: false, team: team({ visibility: "private" }) }), false);
  assert.equal(canViewIssue({ viewerRole: member, trashed: false, team: team({ visibility: "private", member: true }) }), true);
  assert.equal(canViewIssue({ viewerRole: member, trashed: false, team: team({ visibility: "private", parentMember: true }) }), false);
  assert.equal(canViewIssue({ viewerRole: member, trashed: false, team: team({ visibility: "restricted" }) }), false);
  assert.equal(canViewIssue({ viewerRole: member, trashed: false, team: team({ visibility: "restricted", parentMember: true }) }), true);
  assert.equal(canViewIssue({ viewerRole: member, trashed: false, team: team({ visibility: "restricted", parentMember: true, archived: true }) }), false);
  assert.equal(canViewIssue({ viewerRole: member, trashed: true, team: team({ visibility: "public" }) }), false);
});

test("parade failures are the operator, not an empty result", () => {
  assert.equal(paradeFailure(new Error("operator does not exist: text ||| text")), true);
  assert.equal(paradeFailure({ cause: { message: "function pdb.score(uuid) does not exist" } }), true);
  assert.equal(paradeFailure(new Error("relation \"docs\" does not exist")), false);
  assert.equal(paradeFailure(new Error("canceling statement due to statement timeout")), false);
});

test("search statements keep access filters beside the match", () => {
  const docs = [docBm25Sql(USER, "PRD 3"), docPrefixSql(USER, "PRD 3")];
  for (const query of docs) {
    const text = sqlText(query);
    assert.match(text, /effective_doc_role\(d\.id,/);
    assert.match(text, /d\.kind = 'page'/);
    assert.equal(text.includes("plain_text ilike"), false);
    assert.equal(text.includes(USER), true);
  }
  const docBm25 = sqlText(docBm25Sql(USER, "PRD 3"));
  assert.match(docBm25, /plain_text \|\|\|/);
  assert.match(docBm25, /from docs d/);
  assert.doesNotMatch(docBm25, /from docs d\s+left join/);
  assert.match(sqlText(docPrefixSql(USER, "PRD 3")), /regexp_replace\(d\.title, '\\s\+', ' ', 'g'\)/);
  assert.match(sqlText(docPrefixSql(USER, "PRD 3")), /d\.title ilike/);
  assert.match(sqlText(docPrefixSql(USER, "PRD 3")), /f\.name ilike/);
  assert.equal(sqlText(docPrefixSql(USER, "PRD 3")).includes("|||"), false);

  const body = sqlText(docBodySql(USER, "PRD 3"));
  assert.match(body, /plain_text ilike/);
  assert.match(body, /effective_doc_role\(d\.id,/);

  for (const query of [issueBm25Sql(USER, "CLN-12"), issueLexicalSql(USER, "CLN-12")]) {
    const text = sqlText(query);
    assert.match(text, /i\.trashed_at is null/);
    assert.match(text, /viewer\.role = 'admin'/);
    assert.match(text, /i\.team_id is null/);
    assert.match(text, /tv\.archived_at is null/);
    assert.match(text, /tv\.visibility = 'public'/);
    assert.match(text, /tv\.visibility = 'restricted'/);
    assert.match(text, /team_members/);
    assert.match(text, /tv\.parent_team_id/);
    assert.equal(text.includes(USER), true);
  }
  const lexical = sqlText(issueLexicalSql(USER, "CLN-12"));
  assert.equal(lexical.includes("description ilike"), false);
  assert.equal(lexical.includes("comment_text ilike"), false);
  assert.match(lexical, /regexp_replace\(i\.title, '\\s\+', ' ', 'g'\)/);
  assert.match(lexical, /i\.title ilike/);
  assert.match(lexical, /CLN-12%/);
  const eng = sqlText(issueLexicalSql(USER, "ENG"));
  const engOrder = eng.slice(eng.indexOf("order by case"));
  assert.ok(engOrder.indexOf("like") < engOrder.indexOf("i.title ilike"));
  assert.ok(engOrder.indexOf("i.title ilike") < engOrder.indexOf("limit 40"));
  assert.match(engOrder, /ENG%/);
  const huge = sqlText(issueLexicalSql(USER, "99999999999"));
  const hugeWhere = huge.slice(0, huge.indexOf("order by"));
  assert.match(hugeWhere, /regexp_replace\(i\.title/);
  assert.doesNotMatch(hugeWhere, /(?:i\.number|team_number) = 99999999999/);
  const hugeKey = sqlText(issueLexicalSql(USER, "CLN-99999999999"));
  const hugeKeyWhere = hugeKey.slice(0, hugeKey.indexOf("order by"));
  assert.match(hugeKeyWhere, /regexp_replace\(i\.title/);
  assert.doesNotMatch(hugeKeyWhere, /(?:i\.number|team_number) = 99999999999/);
  const bm25 = sqlText(issueBm25Sql(USER, "launch"));
  assert.match(bm25, /comment_text \|\|\|/);
  assert.equal(bm25.includes("description ilike"), false);
  const issueBody = sqlText(issueBodySql(USER, "launch"));
  assert.match(issueBody, /description ilike/);
  assert.match(issueBody, /comment_text ilike/);
  assert.match(issueBody, /i\.trashed_at is null/);
  assert.equal(issueBody.includes("effective_doc_role"), false);
});

test("issue body sql does not use the doc role helper", () => {
  assert.equal(sqlText(issueBodySql(USER, "launch")).includes("effective_doc_role"), false);
  assert.equal(sqlText(issueLexicalSql(OTHER, "notes")).includes(USER), false);
  assert.match(sqlText(issueLexicalSql(OTHER, "notes")), new RegExp(OTHER));
});

test("an empty bm25 result still returns a title prefix and does not scan bodies", async () => {
  const seen: string[] = [];
  const hits = await runSearch("PRD 3", USER, async (query) => {
    const text = sqlText(query);
    seen.push(text);
    if (text.includes("plain_text ilike") || text.includes("description ilike") || text.includes("comment_text ilike")) {
      throw new Error(`body scan: ${text.slice(0, 80)}`);
    }
    if (text.includes("from docs") && !text.includes("|||")) {
      return [
        {
          id: "doc-32",
          title: "PRD 32",
          snippet: "launch notes for PRD 32",
          folder: "Plans / Product",
          updated_at: "2026-12-29T15:04:00.000Z",
        },
      ];
    }
    if (text.includes("from issues") && !text.includes("|||")) {
      return [
        {
          id: "issue-9",
          title: "PRD 32 checklist",
          number: "32",
          team_number: "32",
          team_key: "CLN",
          status: "Todo",
          priority: "urgent",
          snippet: "checklist",
        },
      ];
    }
    return [];
  });
  assert.equal(seen.some((text) => text.includes("|||")), true);
  assert.equal(seen.some((text) => text.includes("plain_text ilike")), false);
  const doc = hits.find((hit) => hit.id === "doc-32");
  const issue = hits.find((hit) => hit.id === "issue-9");
  assert.ok(doc);
  assert.equal(doc?.kind, "doc");
  assert.equal(doc?.folder, "Plans / Product");
  assert.match(doc?.snippet ?? "", /PRD 32/);
  assert.equal(doc?.updatedAt, "2026-12-29T15:04:00.000Z");
  assert.ok(issue);
  assert.equal(issue?.key, "CLN-32");
  assert.equal(issue?.status, "Todo");
  assert.equal(issue?.priority, "urgent");
  assert.ok((issue?.score ?? 0) > 0);
});

test("a ParadeDB failure may scan bodies, and key order prefers the exact issue", async () => {
  const seen: string[] = [];
  const hits = await runSearch("CLN-12", USER, async (query) => {
    const text = sqlText(query);
    seen.push(text);
    if (text.includes("|||")) throw new Error("operator does not exist: text ||| text");
    if (text.includes("from issues") && text.includes("description ilike")) {
      return [
        { id: "wide", title: "Later", number: "123", team_number: "123", team_key: "CLN", status: "Backlog", priority: "none", snippet: "mentions CLN-12 in a comment" },
        { id: "exact", title: "Exact key", number: "12", team_number: "12", team_key: "CLN", status: "In Progress", priority: "high", snippet: "" },
      ];
    }
    return [];
  });
  assert.ok(seen.some((text) => text.includes("description ilike") && text.includes("trashed_at is null")));
  assert.ok(seen.some((text) => text.includes("plain_text ilike") && text.includes("effective_doc_role")));
  assert.equal(hits[0]?.id, "exact");
  assert.equal(hits[0]?.key, "CLN-12");
  assert.equal(hits[0]?.status, "In Progress");
  assert.equal(hits[0]?.priority, "high");
  assert.ok(hits.findIndex((hit) => hit.id === "exact") < hits.findIndex((hit) => hit.id === "wide"));
});

test("a non-parade error does not fall through to a body scan", async () => {
  const seen: string[] = [];
  const hits = await runSearch("launch", USER, async (query) => {
    const text = sqlText(query);
    seen.push(text);
    if (text.includes("|||")) throw new Error("canceling statement due to statement timeout");
    if (text.includes("from docs")) return [{ id: "doc", title: "Launch plan", snippet: "alpha", folder: "Docs", updated_at: "2026-01-02T00:00:00.000Z" }];
    return [];
  });
  assert.equal(seen.some((text) => text.includes("plain_text ilike")), false);
  assert.equal(hits.some((hit) => hit.title === "Launch plan"), true);
});

test("a bare global number outranks title prefixes when the display key differs", async () => {
  const titles = Array.from({ length: 15 }, (_, index) => ({
    id: `title-${index}`,
    title: `100 followup ${index}`,
    number: String(300 + index),
    team_number: String(300 + index),
    team_key: "ENG",
    status: "Todo",
    priority: "none",
    snippet: "",
  }));
  const hits = await runSearch("100", USER, async (query) => {
    const text = sqlText(query);
    if (text.includes("|||")) return [];
    if (text.includes("from issues")) {
      return [
        { id: "global", title: "Fix login", number: "100", team_number: "7", team_key: "ENG", status: "Todo", priority: "none", snippet: "" },
        ...titles,
      ];
    }
    return [];
  });
  assert.equal(hits[0]?.id, "global");
  assert.equal(hits[0]?.key, "ENG-7");
  assert.equal(hits.some((hit) => hit.id === "global"), true);
  assert.equal(hits.length, 15);
});

test("cache keys stay per user", () => {
  assert.equal(searchResultKey("PRD 3", USER).includes(USER), true);
  assert.notEqual(searchResultKey("PRD 3", USER), searchResultKey("PRD 3", OTHER));
  assert.equal(searchResultKey("  PRD   3 ", USER), searchResultKey("prd 3", USER));
  assert.match(searchResultKey("prd", USER), /^search:v2:/);
});
