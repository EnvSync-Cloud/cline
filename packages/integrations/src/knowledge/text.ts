import { createHash } from "node:crypto";
import type { KnowledgeDocument, KnowledgeSourceType } from "@cline/db";

export type KnowledgeNamespace = "workspace" | "public";

export type PlannedChunkSource = {
  remove: false;
  title: string;
  text: string;
  namespaces: KnowledgeNamespace[];
  visibility: "internal" | "public";
  teamId: string;
  projectId: string;
  updatedAt: string;
};

export type PlannedSource = { remove: true } | PlannedChunkSource;

const EMPTY = { remove: true } as const;

function joined(title: string, body: string, extra = ""): string {
  return [title, body, extra]
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 100_000);
}

/** Decides which namespaces receive a source, and when its vectors should be deleted. */
export function planSource(doc: KnowledgeDocument, options: { includeComments: boolean; includeRestricted: boolean }): PlannedSource {
  if (doc.deleted || doc.trashed) return EMPTY;
  if (doc.sourceType === "doc" && doc.restricted && !options.includeRestricted) return EMPTY;
  if ((doc.sourceType === "project" || doc.sourceType === "initiative") && !doc.publicOnRoadmap) return EMPTY;

  const text = joined(doc.title, doc.body, doc.sourceType === "issue" && options.includeComments ? doc.comments : "");
  if (!text) return EMPTY;

  const namespaces: KnowledgeNamespace[] = [];
  if (doc.sourceType === "project" || doc.sourceType === "initiative") namespaces.push("public");
  else namespaces.push("workspace");
  const publishDoc = doc.sourceType === "doc" && doc.visibility === "public" && !doc.restricted;
  const publishIssue = doc.sourceType === "issue" && doc.publicOnRoadmap;
  const publishRelease = doc.sourceType === "release" && doc.released;
  if (publishDoc || publishIssue || publishRelease) namespaces.push("public");

  return {
    remove: false,
    title: doc.title.trim().slice(0, 200) || "Untitled",
    text,
    namespaces,
    visibility: namespaces.includes("public") && doc.sourceType !== "issue" && doc.sourceType !== "release" ? "public" : doc.visibility,
    teamId: doc.teamId ?? "",
    projectId: doc.projectId ?? "",
    updatedAt: doc.updatedAt,
  };
}

export function chunkText(input: string, size = 1600, overlap = 200): string[] {
  const text = input.replace(/\r\n/g, "\n").trim();
  if (!text) return [];
  if (text.length <= size) return [text];
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length && chunks.length < 40) {
    let end = Math.min(text.length, start + size);
    if (end < text.length) {
      const paragraph = text.lastIndexOf("\n\n", end);
      if (paragraph > start + size / 2) end = paragraph;
      else {
        const line = text.lastIndexOf("\n", end);
        if (line > start + size / 2) end = line;
      }
    }
    const piece = text.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= text.length) break;
    const next = Math.max(end - overlap, start + 1);
    start = next;
  }
  return chunks;
}

export function chunkHash(model: string, text: string): string {
  return createHash("sha256").update(model).update("\0").update(text).digest("hex");
}

export function vectorId(sourceType: string, sourceId: string, namespace: string, index: number): string {
  return `${sourceType}:${sourceId}:${namespace}:${index}`;
}

export type RetrievedKnowledgeHit = {
  sourceType: KnowledgeSourceType;
  sourceId: string;
  title: string;
  text: string;
  score: number;
};

/** Drops documents the caller cannot open and issues that are already gone. */
export function visibleKnowledgeHits(hits: RetrievedKnowledgeHit[], visibleDocIds: ReadonlySet<string>, liveIssueIds: ReadonlySet<string>): RetrievedKnowledgeHit[] {
  return hits.filter((hit) => {
    if (hit.sourceType === "doc") return visibleDocIds.has(hit.sourceId);
    if (hit.sourceType === "issue") return liveIssueIds.has(hit.sourceId);
    return hit.sourceType === "release" || hit.sourceType === "project" || hit.sourceType === "initiative";
  });
}

export function assertLocalEmbedUrl(baseUrl: string): void {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error("EMBEDDING_BASE_URL is not a URL.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host !== "localhost" && host !== "127.0.0.1" && host !== "::1") {
    throw new Error("index:local embeds only against a loopback server, so document text stays on this machine.");
  }
}
