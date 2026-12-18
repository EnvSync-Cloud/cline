export type RelationSuggestion = {
  sourceType: "doc" | "issue" | "project" | "release";
  sourceId: string;
  title: string;
  snippet: string;
  href: string;
};

export type SuggestionHit = {
  sourceType: string;
  sourceId: string;
  title: string;
  text?: string;
  snippet?: string;
  key?: string | null;
};

const KINDS = new Set(["doc", "issue", "project", "release"]);

function hrefFor(hit: SuggestionHit): string {
  if (hit.sourceType === "doc") return `/docs/${hit.sourceId}`;
  if (hit.sourceType === "issue") return `/issues/${hit.key || hit.sourceId}`;
  if (hit.sourceType === "project") return `/projects/${hit.sourceId}`;
  return `/releases/${hit.sourceId}`;
}

function titleFor(hit: SuggestionHit): string {
  if (hit.sourceType === "issue" && hit.key) return `${hit.key} ${hit.title}`.trim();
  return hit.title || "Untitled";
}

/** Drops the source itself, saved links, dismissals, and anything that is not a doc link target. */
export function takeSuggestions(
  hits: SuggestionHit[],
  options: {
    sourceType: string;
    sourceId: string | null;
    linked: { targetType: string; targetId: string }[];
    dismissed: { targetType: string; targetId: string }[];
    limit?: number;
  },
): RelationSuggestion[] {
  const linked = new Set(options.linked.map((item) => `${item.targetType}:${item.targetId}`));
  const dismissed = new Set(options.dismissed.map((item) => `${item.targetType}:${item.targetId}`));
  const seen = new Set<string>();
  const out: RelationSuggestion[] = [];
  const limit = options.limit ?? 5;
  for (const hit of hits) {
    if (!KINDS.has(hit.sourceType) || !hit.sourceId) continue;
    if (options.sourceId && hit.sourceType === options.sourceType && hit.sourceId === options.sourceId) continue;
    const key = `${hit.sourceType}:${hit.sourceId}`;
    if (linked.has(key) || dismissed.has(key) || seen.has(key)) continue;
    seen.add(key);
    const sourceType = hit.sourceType as RelationSuggestion["sourceType"];
    out.push({
      sourceType,
      sourceId: hit.sourceId,
      title: titleFor(hit),
      snippet: (hit.text ?? hit.snippet ?? "").replace(/\s+/g, " ").trim().slice(0, 180),
      href: hrefFor(hit),
    });
    if (out.length >= limit) break;
  }
  return out;
}
