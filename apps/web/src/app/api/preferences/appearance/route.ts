import { getSession } from "@/lib/auth";
import { isThemeId, themeIdFromUnknown } from "@/lib/themes";
import { getPreferences, updatePreferences } from "@cline/db";
import { recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized", message: "Sign in required." }, { status: 401 });
  const preferences = await getPreferences(session.user.id);
  return NextResponse.json({ theme: themeIdFromUnknown(preferences.uiState.theme) });
}

export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized", message: "Sign in required." }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "Invalid JSON." }, { status: 400 });
  }
  const theme = body && typeof body === "object" && "theme" in body ? (body as { theme: unknown }).theme : undefined;
  if (!isThemeId(theme)) return NextResponse.json({ error: "bad_request", message: "Unknown theme." }, { status: 400 });
  try {
    const saved = await updatePreferences(session.user.id, { uiState: { theme } });
    await recordAudit({
      actorId: session.user.id,
      action: "preferences.updated",
      entityType: "user",
      entityId: session.user.id,
      metadata: { fields: ["uiState.theme"], theme },
    });
    return NextResponse.json({ theme: isThemeId(saved.uiState.theme) ? saved.uiState.theme : theme });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save the theme.";
    return NextResponse.json({ error: "invalid", message }, { status: 400 });
  }
}
