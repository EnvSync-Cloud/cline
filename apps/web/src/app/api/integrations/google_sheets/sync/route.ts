import { getSession } from "@/lib/auth";
import { createClineSpreadsheet, loadCredentials, syncIssuesToSheet } from "@cline/integrations";
import { upsertProviderConnection } from "@cline/db";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session || session.user.role !== "admin") return NextResponse.json({ error: "Admin only." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { spreadsheetId?: string; create?: boolean };
  try {
    let spreadsheetId = body.spreadsheetId?.trim();
    if (body.create) {
      const creds = await loadCredentials("google_sheets");
      const token = creds?.secrets.accessToken;
      if (!token) return NextResponse.json({ error: "Connect Google Sheets first." }, { status: 400 });
      spreadsheetId = await createClineSpreadsheet(token);
      await upsertProviderConnection({
        provider: "google_sheets",
        scope: "workspace",
        secrets: creds.secrets,
        meta: { ...creds.meta, spreadsheetId },
      });
    }
    const result = await syncIssuesToSheet(spreadsheetId);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
