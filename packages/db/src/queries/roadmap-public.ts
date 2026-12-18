export type RoadmapColumn = "now" | "next" | "later";
export type RoadmapBucket = "planned" | "building" | "shipped";
export type RoadmapLayout = "timeline" | "columns" | "list";

export type PublicRoadmapCard = {
  title: string;
  key: string | null;
  summary: string;
  quarter: string;
  bucket: "Planned" | "Building" | "Shipped";
};

const COLUMNS = new Set<RoadmapColumn>(["now", "next", "later"]);
const BUCKETS = new Set<RoadmapBucket>(["planned", "building", "shipped"]);

export function normalizeQuarter(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/^(\d{4})\s*[- ]?\s*q([1-4])$/i);
  if (!match?.[1] || !match[2]) throw new Error("Use a quarter like 2026 Q2.");
  return `${match[1]} Q${match[2]}`;
}

export function asRoadmapColumn(value: string): RoadmapColumn | "" {
  return COLUMNS.has(value as RoadmapColumn) ? (value as RoadmapColumn) : "";
}

export function asRoadmapBucket(value: string): RoadmapBucket | "" {
  return BUCKETS.has(value as RoadmapBucket) ? (value as RoadmapBucket) : "";
}

export function defaultRoadmapColumn(status: string): RoadmapColumn {
  const value = status.toLowerCase();
  if (/(done|complete|completed|canceled|cancelled|shipped)/.test(value)) return "later";
  if (/(progress|active|started|building)/.test(value)) return "now";
  return "next";
}

export function publicBucketLabel(input: { bucket: string; column: RoadmapColumn; done: boolean }): PublicRoadmapCard["bucket"] {
  const stored = asRoadmapBucket(input.bucket);
  if (stored === "building") return "Building";
  if (stored === "shipped") return "Shipped";
  if (stored === "planned") return "Planned";
  if (input.done) return "Shipped";
  if (input.column === "now") return "Building";
  return "Planned";
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

/** Logged-out roadmap. Title, public summary, quarter, and bucket only. */
export function publicRoadmapHtml(input: { title: string; summary: string; cards: PublicRoadmapCard[] }): string {
  const groups = ["Planned", "Building", "Shipped"] as const;
  const sections = groups
    .map((bucket) => {
      const cards = input.cards.filter((card) => card.bucket === bucket);
      const body = cards.length
        ? cards
            .map((card) => {
              const meta = [card.key, card.quarter].filter(Boolean).join(" · ");
              return `<div class="card"><strong>${escapeHtml(card.title)}</strong>${meta ? `<div class="key">${escapeHtml(meta)}</div>` : ""}${card.summary ? `<p>${escapeHtml(card.summary)}</p>` : ""}</div>`;
            })
            .join("")
        : "";
      return body ? `<h2>${bucket}</h2>${body}` : "";
    })
    .join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(input.title)}</title>
<style>
  body { margin: 0; background: #101114; color: #f4f4f5; font: 15px/1.55 ui-sans-serif, system-ui, sans-serif; }
  main { max-width: 720px; margin: 0 auto; padding: 48px 20px 80px; }
  h1 { font-size: 28px; font-weight: 560; letter-spacing: -0.02em; }
  h2 { margin: 28px 0 8px; font-size: 13px; letter-spacing: 0.04em; text-transform: uppercase; color: #a1a1aa; }
  p { white-space: pre-wrap; }
  .card { border: 1px solid #2a2c33; border-radius: 8px; padding: 10px 12px; margin-top: 8px; }
  .key { color: #a1a1aa; font-family: ui-monospace, monospace; font-size: 12px; }
</style>
</head>
<body><main><h1>${escapeHtml(input.title)}</h1>${input.summary ? `<p>${escapeHtml(input.summary)}</p>` : ""}${sections || `<p>Nothing public yet.</p>`}</main></body>
</html>`;
}
