import { getSession } from "@/lib/auth";
import { findMediaById } from "@cline/db";
import { createPresignedDownloadUrl } from "@cline/integrations";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const media = await findMediaById(id);
  if (!media || media.deletedAt) return NextResponse.json({ error: "File removed" }, { status: media ? 410 : 404 });
  const url = await createPresignedDownloadUrl(media.objectKey);
  return NextResponse.redirect(url);
}
