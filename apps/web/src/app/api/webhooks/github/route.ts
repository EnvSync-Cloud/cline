import { getRepoByFullName } from "@cline/db";
import { decryptSecret } from "@cline/helpers";
import { appWebhookSecret, isAmqpEnabled, markGithubAppUninstalled, publishInbound, syncGitHubEvent, verifyGitHubSignature } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const raw = await request.text();
  const signature = request.headers.get("x-hub-signature-256") ?? "";
  let payload: unknown;
  try {
    payload = JSON.parse(raw) as unknown;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  // Order: org GitHub App (manifest) secret, then GITHUB_WEBHOOK_SECRET, then the per-repo secret.
  const appSecret = await appWebhookSecret();
  let authorized = appSecret ? await verifyGitHubSignature(raw, signature, appSecret) : false;
  if (!authorized) authorized = await verifyGitHubSignature(raw, signature);
  if (!authorized) {
    const fullName = payload && typeof payload === "object" && "repository" in payload ? (payload as { repository?: { full_name?: string } }).repository?.full_name : "";
    if (fullName) {
      const repo = await getRepoByFullName(fullName);
      if (repo?.webhookSecretEnc) {
        try {
          authorized = await verifyGitHubSignature(raw, signature, decryptSecret(repo.webhookSecretEnc));
        } catch {
          authorized = false;
        }
      }
    }
  }
  if (!authorized) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  const event = request.headers.get("x-github-event") ?? "";
  const deliveryId = request.headers.get("x-github-delivery");
  if (event === "installation" && payload && typeof payload === "object") {
    const body = payload as { action?: string; installation?: { id?: number } };
    if ((body.action === "deleted" || body.action === "suspend") && typeof body.installation?.id === "number") await markGithubAppUninstalled(body.installation.id);
  }
  if (isAmqpEnabled()) {
    const published = await publishInbound("github", event, {
      id: deliveryId || crypto.randomUUID(),
      kind: "inbound",
      provider: "github",
      event,
      receivedAt: new Date().toISOString(),
      attempts: 0,
      payload,
      rawBody: raw,
      deliveryId: deliveryId ?? undefined,
    });
    if (published.ok) return NextResponse.json({ ok: true, queued: true }, { status: 202 });
  }
  const result = await syncGitHubEvent(event, payload, { deliveryId });
  return NextResponse.json({ ok: true, ...result });
}
