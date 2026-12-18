import { KnowledgeSettings } from "@/components/settings/knowledge-settings";
import { getSession } from "@/lib/auth";
import { getKnowledgeConfig, latestIndexRun } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function KnowledgeSettingsPage() {
  const session = await getSession();
  if (!session) return null;
  const [config, lastRun] = await Promise.all([getKnowledgeConfig(), latestIndexRun()]);
  return (
    <KnowledgeSettings
      isAdmin={session.user.role === "admin"}
      settings={{
        host: config.host,
        hasKey: Boolean(config.keyEnc),
        model: config.model,
        includeComments: config.includeComments,
        includeRestricted: config.includeRestricted,
        dimensions: config.dimensions,
        lastRun: lastRun
          ? {
              mode: lastRun.mode,
              model: lastRun.model,
              status: lastRun.status,
              chunks: lastRun.chunks,
              deleted: lastRun.deleted,
              sources: lastRun.sources,
              error: lastRun.error,
              startedAt: lastRun.startedAt,
              finishedAt: lastRun.finishedAt,
            }
          : null,
      }}
    />
  );
}
