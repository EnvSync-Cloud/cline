import { listDismissedRelations, searchWorkspace } from "@cline/db";
import { searchKnowledge } from "@cline/integrations";
import { takeSuggestions, type RelationSuggestion, type SuggestionHit } from "./relation-rank";

export type { RelationSuggestion, SuggestionHit };
export { takeSuggestions };

const MIN_QUERY = 12;
const MAX_QUERY = 800;

function clip(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY);
}

/** BM25 scores a short title better than a whole note. Pinecone still sees the longer text. */
function keywordQuery(text: string): string {
  const line = text
    .split("\n")
    .map((item) => item.trim())
    .find((item) => item.length >= MIN_QUERY);
  return (line ?? text).replace(/\s+/g, " ").trim().slice(0, 120);
}

function unavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("Pinecone") || message.includes("Knowledge search needs");
}

/**
 * Pinecone neighbors when the index is configured.
 * An empty Pinecone result stays empty. Keyword search runs only when that call throws,
 * including a workspace with no Pinecone key.
 */
async function neighborHits(text: string, userId: string): Promise<SuggestionHit[]> {
  try {
    const semantic = await searchKnowledge(clip(text), userId);
    return semantic.map((hit) => ({ sourceType: hit.sourceType, sourceId: hit.sourceId, title: hit.title, text: hit.text }));
  } catch (error) {
    if (!unavailable(error)) console.error("knowledge suggestions unavailable", error);
    const keyword = await searchWorkspace(keywordQuery(text), userId);
    return keyword.map((hit) => ({ sourceType: hit.kind, sourceId: hit.id, title: hit.title, snippet: hit.snippet, key: hit.key }));
  }
}

export async function suggestRelations(input: {
  userId: string;
  text: string;
  sourceType: "doc" | "issue";
  sourceId: string;
  linked: { targetType: string; targetId: string }[];
}): Promise<RelationSuggestion[]> {
  try {
    const query = clip(input.text);
    if (query.length < MIN_QUERY) return [];
    const [hits, dismissed] = await Promise.all([neighborHits(input.text, input.userId), listDismissedRelations(input.sourceType, input.sourceId)]);
    return takeSuggestions(hits, { sourceType: input.sourceType, sourceId: input.sourceId, linked: input.linked, dismissed, limit: 5 });
  } catch (error) {
    console.error("relation suggestions failed", error);
    return [];
  }
}

export async function similarIssues(userId: string, text: string): Promise<RelationSuggestion[]> {
  try {
    const query = clip(text);
    if (query.length < MIN_QUERY) return [];
    const hits = (await neighborHits(text, userId)).filter((hit) => hit.sourceType === "issue");
    return takeSuggestions(hits, { sourceType: "issue", sourceId: null, linked: [], dismissed: [], limit: 5 });
  } catch (error) {
    console.error("similar issues failed", error);
    return [];
  }
}
