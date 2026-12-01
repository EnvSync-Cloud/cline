import { getSession } from "@/lib/auth";
import { findMediaByKey } from "@cline/db";
import { createPresignedDownloadUrl } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const key = new URL(request.url).searchParams.get("key") ?? "";
  if (!key) return NextResponse.json({ error: "key is required" }, { status: 400 });
  const media = await findMediaByKey(key);
  if (!media) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const url = await createPresignedDownloadUrl(key);
    return NextResponse.redirect(url);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read the object";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
