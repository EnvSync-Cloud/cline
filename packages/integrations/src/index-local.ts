import { pathToFileURL } from "node:url";
import { runConfiguredKnowledgeIndex } from "./knowledge/run.js";
import { assertLocalEmbedUrl } from "./knowledge/text.js";

async function main() {
  const baseUrl = process.env.EMBEDDING_BASE_URL?.trim() ?? "";
  const model = process.env.EMBEDDING_MODEL?.trim() ?? "";
  const host = process.env.PINECONE_HOST?.trim() ?? "";
  const apiKey = process.env.PINECONE_API_KEY?.trim() ?? "";
  if (!baseUrl || !model || !host || !apiKey) {
    console.error("Set EMBEDDING_BASE_URL, EMBEDDING_MODEL, PINECONE_HOST, and PINECONE_API_KEY.");
    process.exitCode = 1;
    return;
  }
  assertLocalEmbedUrl(baseUrl);
  const result = await runConfiguredKnowledgeIndex({
    mode: "local",
    embed: { baseUrl, apiKey: process.env.EMBEDDING_API_KEY?.trim() || null, model },
    pinecone: { host, apiKey },
  });
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== "ok") process.exitCode = 1;
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
if (entry === import.meta.url) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "index:local failed");
    process.exitCode = 1;
  });
}
