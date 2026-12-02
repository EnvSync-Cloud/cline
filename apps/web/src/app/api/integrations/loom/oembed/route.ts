import { getSession } from "@/lib/auth";
import { previewLoomUrl } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(request.url).searchParams.get("url") ?? "";
  try {
    const preview = await previewLoomUrl(url);
    return NextResponse.json({ ok: true, preview });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Unfurl failed." }, { status: 400 });
  }
}
