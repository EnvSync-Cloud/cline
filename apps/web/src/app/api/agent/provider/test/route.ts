import { getSession } from "@/lib/auth";
import { AgentConfigError, resolveProviderRequest, testAgentProvider } from "@/lib/agent/provider";
import { AGENT_PRESETS } from "@/lib/agent/presets";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const schema = z.object({
  preset: z.enum(AGENT_PRESETS),
  baseUrl: z.string().trim().min(1).max(300),
  model: z.string().trim().max(120).optional(),
  apiKey: z.string().max(2000).optional(),
});

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized", message: "Sign in required." }, { status: 401 });
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "Invalid JSON." }, { status: 400 });
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ ok: false, message: "Check the provider URL." }, { status: 400 });
  try {
    const provider = await resolveProviderRequest(session.user.id, parsed.data);
    const result = await testAgentProvider(provider);
    return NextResponse.json(result, { status: result.ok ? 200 : 422 });
  } catch (error) {
    const message = error instanceof AgentConfigError ? error.message : "Could not reach the provider.";
    return NextResponse.json({ ok: false, message }, { status: 400 });
  }
}
