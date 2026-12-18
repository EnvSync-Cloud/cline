import {
  clearKnowledgeDirty,
  effectiveDocRole,
  finishIndexRun,
  getKnowledgeConfig,
  latestSuccessfulIndexRun,
  listKnowledgeChunkSources,
  listKnowledgeChunks,
  listKnowledgeDirty,
  liveIssueIds,
  loadDirtyKnowledgeDocuments,
  loadKnowledgeCorpus,
  replaceKnowledgeChunks,
  saveKnowledgeConfig,
  setKnowledgeDimensions,
  startIndexRun,
  tryAdvisoryLock,
  type KnowledgeDocument,
  type KnowledgeDirtyRow,
  type KnowledgeSourceType,
} from "@cline/db";
import { decryptSecret } from "@cline/helpers";
import { embedTargetForUser, embedTexts, type EmbedTarget } from "./embed.js";
import { pineconeClient, type PineconeClient, type PineconeVector } from "./pinecone.js";
import { chunkHash, chunkText, planSource, vectorId, visibleKnowledgeHits, type RetrievedKnowledgeHit } from "./text.js";

const LOCK_KEY = 481516237;
const NAMESPACES = ["workspace", "public"] as const;

export type KnowledgeRunResult = {
  status: "ok" | "error" | "skipped" | "busy";
  mode: string;
  model: string;
  chunks: number;
  deleted: number;
  sources: number;
  error: string | null;
};

function result(patch: Partial<KnowledgeRunResult> & Pick<KnowledgeRunResult, "status" | "mode">): KnowledgeRunResult {
  return { model: "", chunks: 0, deleted: 0, sources: 0, error: null, ...patch };
}

async function removeSource(client: PineconeClient, sourceType: string, sourceId: string): Promise<number> {
  const existing = await listKnowledgeChunks(sourceType, sourceId);
  for (const namespace of NAMESPACES) {
    await client.deleteSource(namespace, sourceType, sourceId);
  }
  await replaceKnowledgeChunks(sourceType, sourceId, []);
  return existing.length;
}

async function indexDocument(doc: KnowledgeDocument, client: PineconeClient, target: EmbedTarget, options: { includeComments: boolean; includeRestricted: boolean; dimensions: number | null }): Promise<{ chunks: number; deleted: number; dimensions: number | null }> {
  const plan = planSource(doc, options);
  if (plan.remove) {
    const deleted = await removeSource(client, doc.sourceType, doc.sourceId);
    return { chunks: 0, deleted, dimensions: options.dimensions };
  }
  const pieces = chunkText(plan.text);
  const wanted = plan.namespaces.flatMap((namespace) =>
    pieces.map((text, index) => ({
      vectorId: vectorId(doc.sourceType, doc.sourceId, namespace, index),
      namespace,
      text,
      hash: chunkHash(target.model, text),
    })),
  );
  const existing = await listKnowledgeChunks(doc.sourceType, doc.sourceId);
  const previous = new Map(existing.map((row) => [row.vectorId, row]));
  const fresh = wanted.filter((item) => {
    const prior = previous.get(item.vectorId);
    return !prior || prior.contentHash !== item.hash || prior.model !== target.model;
  });
  const embedded = await embedTexts(target, fresh.map((item) => item.text));
  const width = embedded[0]?.length ?? options.dimensions;
  if (width && options.dimensions && width !== options.dimensions) {
    throw new Error(`This embedding model returns ${width} dimensions. The index was built with ${options.dimensions}. Point Pinecone at an index of the new size, then reindex. Existing vectors were left in place.`);
  }
  const vectorsByNamespace = new Map<string, PineconeVector[]>();
  fresh.forEach((item, index) => {
    const values = embedded[index];
    if (!values) return;
    const list = vectorsByNamespace.get(item.namespace) ?? [];
    list.push({
      id: item.vectorId,
      values,
      metadata: {
        sourceType: doc.sourceType,
        sourceId: doc.sourceId,
        title: plan.title,
        text: item.text.slice(0, 800),
        visibility: plan.visibility,
        teamId: plan.teamId,
        projectId: plan.projectId,
        updatedAt: plan.updatedAt,
        contentHash: item.hash,
      },
    });
    vectorsByNamespace.set(item.namespace, list);
  });
  for (const [namespace, vectors] of vectorsByNamespace) await client.upsert(namespace, vectors);
  const wantedIds = new Set(wanted.map((item) => item.vectorId));
  const stale = existing.filter((row) => !wantedIds.has(row.vectorId));
  const staleByNamespace = new Map<string, string[]>();
  for (const row of stale) staleByNamespace.set(row.namespace, [...(staleByNamespace.get(row.namespace) ?? []), row.vectorId]);
  for (const [namespace, ids] of staleByNamespace) await client.deleteIds(namespace, ids);
  await replaceKnowledgeChunks(
    doc.sourceType,
    doc.sourceId,
    wanted.map((item) => ({ vectorId: item.vectorId, namespace: item.namespace, contentHash: item.hash, model: target.model })),
  );
  return { chunks: wanted.length, deleted: stale.length, dimensions: width };
}

async function finishUnstarted(
  mode: string,
  message: string,
  config: { model: string; includeComments: boolean; includeRestricted: boolean; dimensions: number | null },
): Promise<KnowledgeRunResult> {
  if (mode === "incremental") return result({ status: "skipped", mode, error: message });
  const runId = await startIndexRun({
    mode,
    model: config.model,
    includeComments: config.includeComments,
    includeRestricted: config.includeRestricted,
  });
  await finishIndexRun(runId, { status: "error", chunks: 0, deleted: 0, sources: 0, dimensions: config.dimensions, error: message });
  return result({ status: "error", mode, model: config.model, error: message });
}

async function execute(input: { mode: string; target: EmbedTarget; client: PineconeClient; includeComments: boolean; includeRestricted: boolean; dimensions: number | null }): Promise<KnowledgeRunResult> {
  const runId = await startIndexRun({ mode: input.mode, model: input.target.model, includeComments: input.includeComments, includeRestricted: input.includeRestricted });
  let chunks = 0;
  let deleted = 0;
  let sources = 0;
  let dimensions = input.dimensions;
  try {
    const full = input.mode === "full" || input.mode === "local";
    const dirty = full ? [] : await listKnowledgeDirty(40);
    const loaded = full ? { documents: await loadKnowledgeCorpus(), claimed: [] as KnowledgeDirtyRow[] } : await loadDirtyKnowledgeDocuments(dirty);
    for (const doc of loaded.documents) {
      const outcome = await indexDocument(doc, input.client, input.target, { includeComments: input.includeComments, includeRestricted: input.includeRestricted, dimensions });
      chunks += outcome.chunks;
      deleted += outcome.deleted;
      sources += 1;
      if (outcome.dimensions) dimensions = outcome.dimensions;
    }
    if (full) {
      const live = new Set(loaded.documents.map((doc) => `${doc.sourceType}:${doc.sourceId}`));
      for (const source of await listKnowledgeChunkSources()) {
        if (live.has(`${source.sourceType}:${source.sourceId}`)) continue;
        deleted += await removeSource(input.client, source.sourceType, source.sourceId);
      }
    } else {
      await clearKnowledgeDirty(loaded.claimed);
    }
    if (dimensions && dimensions !== input.dimensions) await setKnowledgeDimensions(dimensions);
    await finishIndexRun(runId, { status: "ok", chunks, deleted, sources, dimensions, error: null });
    return result({ status: "ok", mode: input.mode, model: input.target.model, chunks, deleted, sources });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The knowledge index failed.";
    await finishIndexRun(runId, { status: "error", chunks, deleted, sources, dimensions, error: message });
    return result({ status: "error", mode: input.mode, model: input.target.model, chunks, deleted, sources, error: message });
  }
}

export async function runConfiguredKnowledgeIndex(input: {
  mode: "full" | "incremental" | "local";
  actorUserId?: string | null;
  embed?: EmbedTarget;
  pinecone?: { host: string; apiKey: string };
}): Promise<KnowledgeRunResult> {
  const config = await getKnowledgeConfig();
  const host = input.pinecone?.host || config.host;
  const apiKey = input.pinecone?.apiKey || (config.keyEnc ? decryptSecret(config.keyEnc) : "");
  if (!host || !apiKey) {
    return finishUnstarted(input.mode, "Add a Pinecone host and API key in Settings → Features → Knowledge.", config);
  }
  let target: EmbedTarget;
  try {
    if (input.embed) target = input.embed;
    else {
      const userId = input.actorUserId || config.embeddingUserId;
      if (!userId) throw new Error("Save knowledge settings as an admin so cloud indexing can use that agent provider.");
      if (input.actorUserId && input.actorUserId !== config.embeddingUserId) {
        await saveKnowledgeConfig({
          host: config.host,
          model: config.model,
          embeddingUserId: input.actorUserId,
          includeComments: config.includeComments,
          includeRestricted: config.includeRestricted,
        });
      }
      target = await embedTargetForUser(userId, config.model);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "The embedding provider is not ready.";
    return finishUnstarted(input.mode, message, config);
  }
  const last = await latestSuccessfulIndexRun();
  let mode = input.mode;
  if (mode === "incremental" && (!last || last.model !== target.model || last.includeComments !== config.includeComments || last.includeRestricted !== config.includeRestricted)) {
    mode = "full";
  }
  const locked = await tryAdvisoryLock(LOCK_KEY, () =>
    execute({
      mode,
      target,
      client: pineconeClient(host, apiKey),
      includeComments: config.includeComments,
      includeRestricted: config.includeRestricted,
      dimensions: config.dimensions,
    }),
  );
  if (!locked.acquired) return result({ status: "busy", mode, model: target.model, error: "A knowledge index is already running." });
  return locked.value;
}

function metaText(metadata: Record<string, unknown>, key: string): string {
  const value = metadata[key];
  return typeof value === "string" ? value : "";
}

function isSourceType(value: string): value is KnowledgeSourceType {
  return value === "doc" || value === "issue" || value === "release" || value === "project" || value === "initiative";
}

/** Embeds the query, reads the workspace namespace, then drops anything this user cannot open. */
export async function searchKnowledge(query: string, userId: string): Promise<RetrievedKnowledgeHit[]> {
  const text = query.trim();
  if (!text) return [];
  const config = await getKnowledgeConfig();
  if (!config.host || !config.keyEnc || !config.model || !config.embeddingUserId) {
    throw new Error("Knowledge search needs a Pinecone host, API key, embedding model, and an admin agent provider.");
  }
  const target = await embedTargetForUser(config.embeddingUserId, config.model);
  const [vector] = await embedTexts(target, [text]);
  if (!vector) return [];
  const matches = await pineconeClient(config.host, decryptSecret(config.keyEnc)).query("workspace", vector, 12);
  const hits: RetrievedKnowledgeHit[] = [];
  for (const match of matches) {
    const sourceType = metaText(match.metadata, "sourceType");
    const sourceId = metaText(match.metadata, "sourceId");
    if (!isSourceType(sourceType) || !sourceId) continue;
    hits.push({ sourceType, sourceId, title: metaText(match.metadata, "title") || "Untitled", text: metaText(match.metadata, "text"), score: match.score });
  }
  const visible = new Set<string>();
  for (const hit of hits) {
    if (hit.sourceType !== "doc") continue;
    if (await effectiveDocRole(hit.sourceId, userId)) visible.add(hit.sourceId);
  }
  const live = new Set(await liveIssueIds(hits.filter((hit) => hit.sourceType === "issue").map((hit) => hit.sourceId)));
  return visibleKnowledgeHits(hits, visible, live);
}
