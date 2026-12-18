import assert from "node:assert/strict";
import test from "node:test";
import { defaultRoadmapColumn, normalizeQuarter, publicBucketLabel, publicRoadmapHtml } from "./roadmap-public.js";

test("quarters normalize and junk is rejected", () => {
  assert.equal(normalizeQuarter("2026 q2"), "2026 Q2");
  assert.equal(normalizeQuarter("2026-Q1"), "2026 Q1");
  assert.equal(normalizeQuarter(""), "");
  assert.throws(() => normalizeQuarter("soon"), /2026 Q2/);
});

test("columns and public buckets follow status unless overridden", () => {
  assert.equal(defaultRoadmapColumn("In Progress"), "now");
  assert.equal(defaultRoadmapColumn("Done"), "later");
  assert.equal(defaultRoadmapColumn("planned"), "next");
  assert.equal(publicBucketLabel({ bucket: "", column: "now", done: false }), "Building");
  assert.equal(publicBucketLabel({ bucket: "", column: "next", done: true }), "Shipped");
  assert.equal(publicBucketLabel({ bucket: "planned", column: "now", done: true }), "Planned");
});

test("public roadmap html keeps owner, health, and workflow names off the page", () => {
  const html = publicRoadmapHtml({
    title: "Roadmap",
    summary: "What we are shipping",
    cards: [{ title: "Auth", key: "CLN-2", summary: "Sign-in for members", quarter: "2026 Q2", bucket: "Building" }],
  });
  assert.match(html, /Auth/);
  assert.match(html, /Sign-in for members/);
  assert.match(html, /2026 Q2/);
  assert.match(html, /CLN-2/);
  assert.match(html, /<h2>Building<\/h2>/);
  assert.equal(html.includes("health"), false);
  assert.equal(html.includes("In Progress"), false);
  assert.equal(html.includes("Maya"), false);
  assert.equal(html.includes("estimate"), false);
});
