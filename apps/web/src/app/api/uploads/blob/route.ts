import { getSession } from "@/lib/auth";
import { findMediaByKey } from "@cline/db";
import { blobObjectKey, isValidBlobId, readStoredObject } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Streams a stored object through the app so editors can fetch it same-origin.
 * - `?blobId=<hash>` resolves an editor blob (BlockSuite uses the content hash as the blob id).
 * - `?key=<objectKey>` resolves any recorded object key.
 */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const blobId = params.get("blobId") ?? "";
  const legacyKey = params.get("key") ?? "";
  let key = legacyKey;
  if (blobId) {
    if (!isValidBlobId(blobId)) return NextResponse.json({ error: "Invalid blob id" }, { status: 400 });
    key = blobObjectKey(blobId);
  }
  if (!key) return NextResponse.json({ error: "blobId or key is required" }, { status: 400 });
  const media = await findMediaByKey(key);
  if (!media || media.deletedAt) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const stored = await readStoredObject(key);
    if (!stored) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const contentType = media.contentType || stored.contentType || "application/octet-stream";
    const isImage = /^image\/(png|jpe?g|gif|webp|avif|bmp)$/i.test(contentType);
    const headers = new Headers({
      "content-type": contentType,
      "x-content-type-options": "nosniff",
      // Never let an uploaded file run script in our origin (SVG, HTML, ...).
      "content-security-policy": "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'",
      "content-disposition": isImage ? "inline" : "attachment",
      "cache-control": blobId ? "private, max-age=31536000, immutable" : "private, max-age=300",
    });
    if (stored.contentLength != null) headers.set("content-length", String(stored.contentLength));
    return new Response(stored.body, { status: 200, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read the object";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
