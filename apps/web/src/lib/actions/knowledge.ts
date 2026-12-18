"use server";

import { saveKnowledgeConfig } from "@cline/db";
import { encryptSecret } from "@cline/helpers";
import { normalizePineconeHost, runConfiguredKnowledgeIndex } from "@cline/integrations";
import { revalidatePath } from "next/cache";
import { audit, requireAdmin } from "../action-context";

const PATH = "/settings/features/knowledge";

export async function saveKnowledgeSettingsAction(input: {
  host: string;
  apiKey: string;
  model: string;
  includeComments: boolean;
  includeRestricted: boolean;
}) {
  const admin = await requireAdmin();
  const host = normalizePineconeHost(input.host);
  const model = input.model.trim();
  const apiKey = input.apiKey.trim();
  await saveKnowledgeConfig({
    host,
    keyEnc: apiKey ? encryptSecret(apiKey) : undefined,
    model,
    embeddingUserId: admin.id,
    includeComments: Boolean(input.includeComments),
    includeRestricted: Boolean(input.includeRestricted),
  });
  await audit("knowledge.settings_saved", "knowledge", "workspace", {
    host,
    model,
    includeComments: Boolean(input.includeComments),
    includeRestricted: Boolean(input.includeRestricted),
    keyUpdated: Boolean(apiKey),
  });
  revalidatePath(PATH);
}

export async function reindexKnowledgeAction() {
  const admin = await requireAdmin();
  const result = await runConfiguredKnowledgeIndex({ mode: "full", actorUserId: admin.id });
  await audit("knowledge.reindex", "knowledge", "workspace", { status: result.status, mode: result.mode, sources: result.sources });
  revalidatePath(PATH);
  return result;
}
