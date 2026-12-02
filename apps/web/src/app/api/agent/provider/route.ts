import { getSession } from "@/lib/auth";
import { AgentConfigError, clearAgentProviderKey, getPublicAgentProvider, saveAgentProvider } from "@/lib/agent/provider";
import { AGENT_PRESETS, type AgentToolMode } from "@/lib/agent/presets";
import { recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const saveSchema = z.object({
  preset: z.enum(AGENT_PRESETS),
  baseUrl: z.string().trim().min(1).max(300),
  model: z.string().trim().min(1).max(120),
  apiKey: z.string().max(2000).optional(),
  toolMode: z.enum(["tools", "context"]).optional(),
});

async function sessionOr401() {
  const session = await getSession();
  if (!session) return { session: null, response: NextResponse.json({ error: "unauthorized", message: "Sign in required." }, { status: 401 }) };
  return { session, response: null };
}

function configError(error: unknown) {
  if (error instanceof AgentConfigError) {
    const status = error.code === "forbidden_url" || error.code === "invalid" ? 400 : 409;
    return NextResponse.json({ error: error.code, message: error.message }, { status });
  }
  const message = error instanceof Error ? error.message : "Could not save the provider.";
  const status = /too large/i.test(message) ? 413 : 400;
  return NextResponse.json({ error: "invalid", message }, { status });
}

export async function GET() {
  const { session, response } = await sessionOr401();
  if (!session) return response;
  return NextResponse.json(await getPublicAgentProvider(session.user.id));
}

export async function PUT(request: Request) {
  const { session, response } = await sessionOr401();
  if (!session) return response;
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "Invalid JSON." }, { status: 400 });
  }
  const parsed = saveSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "bad_request", message: "Check the provider, URL, and model." }, { status: 400 });
  try {
    const saved = await saveAgentProvider(session.user.id, { ...parsed.data, toolMode: parsed.data.toolMode as AgentToolMode | undefined });
    await recordAudit({
      actorId: session.user.id,
      action: "agent.provider_updated",
      entityType: "user",
      entityId: session.user.id,
      metadata: {
        preset: saved.publicConfig.preset,
        baseUrl: saved.publicConfig.baseUrl,
        model: saved.publicConfig.model,
        toolMode: saved.publicConfig.toolMode,
        key: saved.keyAction,
      },
    });
    return NextResponse.json(saved.publicConfig);
  } catch (error) {
    return configError(error);
  }
}

export async function DELETE() {
  const { session, response } = await sessionOr401();
  if (!session) return response;
  try {
    const before = await getPublicAgentProvider(session.user.id);
    const next = await clearAgentProviderKey(session.user.id);
    await recordAudit({
      actorId: session.user.id,
      action: "agent.provider_updated",
      entityType: "user",
      entityId: session.user.id,
      metadata: { preset: before.preset, model: before.model, baseUrl: before.baseUrl, key: "removed" },
    });
    return NextResponse.json(next);
  } catch (error) {
    return configError(error);
  }
}
