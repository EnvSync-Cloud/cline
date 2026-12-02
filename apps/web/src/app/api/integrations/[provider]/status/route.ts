import { getSession } from "@/lib/auth";
import { getProviderStatus, parseIntegrationProvider } from "@cline/db";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ provider: string }> }) {
  const session = await getSession();
  if (!session || session.user.role !== "admin") return NextResponse.json({ error: "Admin only." }, { status: 403 });
  const { provider: slug } = await context.params;
  const provider = parseIntegrationProvider(slug) ?? parseIntegrationProvider(slug.replace(/-/g, "_"));
  if (!provider) return NextResponse.json({ error: "Unknown integration." }, { status: 404 });
  return NextResponse.json(await getProviderStatus(provider));
}
