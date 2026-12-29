import assert from "node:assert/strict";
import test from "node:test";
import { compareNaturalTitle, compareTreeItems, planRankUpdates, reorderIds, sortTreeItems } from "./doc-order.js";

test("natural title order sorts numeric suffixes", () => {
  const titles = ["PRD 27", "PRD 2", "PRD 00", "PRD 10", "prd 02"];
  const sorted = titles.slice().sort(compareNaturalTitle);
  assert.deepEqual(sorted, ["PRD 00", "PRD 2", "prd 02", "PRD 10", "PRD 27"]);
});

test("manual order uses rank and breaks ties with natural titles", () => {
  const items = [
    { id: "later", rank: "a0", title: "PRD 27", updatedAt: "2026-12-29T00:00:00.000Z" },
    { id: "early", rank: "a0", title: "PRD 00", updatedAt: "2026-01-01T00:00:00.000Z" },
    { id: "mid", rank: "a0", title: "PRD 02", updatedAt: "2026-06-01T00:00:00.000Z" },
  ];
  assert.deepEqual(
    sortTreeItems(items, "manual").map((item) => item.title),
    ["PRD 00", "PRD 02", "PRD 27"],
  );
  assert.deepEqual(
    sortTreeItems(items, "title-desc").map((item) => item.title),
    ["PRD 27", "PRD 02", "PRD 00"],
  );
  assert.deepEqual(
    sortTreeItems(items, "updated").map((item) => item.id),
    ["later", "mid", "early"],
  );
});

test("a saved rank order beats title order in manual mode", () => {
  const items = [
    { id: "a", rank: "a2", title: "PRD 00" },
    { id: "b", rank: "a0", title: "PRD 27" },
    { id: "c", rank: "a1", title: "PRD 10" },
  ];
  assert.deepEqual(
    sortTreeItems(items, "manual").map((item) => item.id),
    ["b", "c", "a"],
  );
  assert.equal(compareTreeItems(items[1]!, items[0]!, "manual") < 0, true);
});

test("reorderIds can place an item first, and a no-op drop stays put", () => {
  assert.deepEqual(reorderIds(["a", "b", "c"], "c", "a", "before"), ["c", "a", "b"]);
  assert.deepEqual(reorderIds(["a", "b", "c"], "a", "c", "after"), ["b", "c", "a"]);
  assert.deepEqual(reorderIds(["a", "b", "c"], "a", "b", "after"), ["b", "a", "c"]);
  assert.equal(reorderIds(["a", "b", "c"], "b", "b", "before"), null);
  assert.equal(reorderIds(["a", "b", "c"], "a", "b", "before"), null);
});

test("planRankUpdates rewrites duplicate ranks so the dropped order persists", () => {
  const current = new Map([
    ["a", "a0"],
    ["b", "a0"],
    ["c", "a0"],
  ]);
  const updates = planRankUpdates(["c", "a", "b"], current);
  const rank = new Map(current);
  for (const update of updates) rank.set(update.id, update.rank);
  assert.equal(updates.length > 0, true);
  assert.equal(rank.get("c")! < rank.get("a")!, true);
  assert.equal(rank.get("a")! < rank.get("b")!, true);
  const applied = ["c", "a", "b"].map((id) => ({ id, rank: rank.get(id) ?? "", title: id }));
  assert.deepEqual(
    sortTreeItems(applied, "manual").map((item) => item.id),
    ["c", "a", "b"],
  );
});

test("planRankUpdates leaves a strictly ordered list alone", () => {
  const current = new Map([
    ["a", "a0"],
    ["b", "a1"],
    ["c", "a2"],
  ]);
  assert.deepEqual(planRankUpdates(["a", "b", "c"], current), []);
});
