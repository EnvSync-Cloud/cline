import { getSession } from "@/lib/auth";
import { findMediaById } from "@cline/db";
import { createPresignedDownloadUrl, readStoredObject, usesLocalStorage } from "@cline/integrations";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const media = await findMediaById(id);
  if (!media || media.deletedAt) return NextResponse.json({ error: "File removed" }, { status: media ? 410 : 404 });
  if (usesLocalStorage()) {
    const stored = await readStoredObject(media.objectKey);
    if (!stored) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const isImage = /^image\/(png|jpe?g|gif|webp|avif|bmp)$/i.test(media.contentType);
    const headers = new Headers({
      "content-type": media.contentType || "application/octet-stream",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'",
      "content-disposition": isImage ? "inline" : "attachment",
      "cache-control": "private, max-age=300",
    });
    if (stored.contentLength != null) headers.set("content-length", String(stored.contentLength));
    return new Response(stored.body, { status: 200, headers });
  }
  const url = await createPresignedDownloadUrl(media.objectKey);
  return NextResponse.redirect(url);
}
