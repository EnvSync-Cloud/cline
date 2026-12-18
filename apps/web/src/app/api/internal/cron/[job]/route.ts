import { captureCycleDiff } from "@/lib/analytics/cycle-diff";
import { getEnv } from "@cline/config";
import { listTeamCycles, runCycleJob, runDigestJob, runRepoSyncJob, runStatsJob, runUsageJob } from "@cline/db";
import { installInboxSync, runConfiguredKnowledgeIndex, runWebhookJob, syncDrataFindings, syncIssuesToAirtable, syncIssuesToSheet, syncVantaFindings } from "@cline/integrations";

installInboxSync();

export const dynamic = "force-dynamic";

async function run(request: Request, context: { params: Promise<{ job: string }> }) {
  const secret = getEnv().CRON_SECRET.trim();
  const header = request.headers.get("x-cron-secret") || request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!secret || header !== secret) return new Response("Unauthorized", { status: 401 });
  const { job } = await context.params;
  if (job === "cycles") {
    const before = await listTeamCycles();
    const result = await runCycleJob();
    captureCycleDiff("workspace", before, await listTeamCycles());
    return Response.json(result);
  }
  if (job === "stats") return Response.json(await runStatsJob());
  if (job === "digest") return Response.json(await runDigestJob());
  if (job === "repo-sync") return Response.json(await runRepoSyncJob());
  if (job === "webhooks") return Response.json(await runWebhookJob());
  if (job === "usage") return Response.json(await runUsageJob());
  if (job === "sheets") return Response.json(await syncIssuesToSheet());
  if (job === "airtable") return Response.json(await syncIssuesToAirtable());
  if (job === "vanta") return Response.json(await syncVantaFindings());
  if (job === "drata") return Response.json(await syncDrataFindings());
  if (job === "knowledge-index") return Response.json(await runConfiguredKnowledgeIndex({ mode: "incremental" }));
  return new Response("Not found", { status: 404 });
}

export async function GET(request: Request, context: { params: Promise<{ job: string }> }) {
  return run(request, context);
}

export async function POST(request: Request, context: { params: Promise<{ job: string }> }) {
  return run(request, context);
}
