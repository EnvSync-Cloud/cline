import { getSession } from "@/lib/auth";
import {
  bufferStoredObject,
  isThumbnailableImage,
  storeMediaThumbnail,
  thumbnailObjectKey,
  THUMBNAIL_CONTENT_TYPE,
} from "@/lib/media-thumbnails";
import { findMediaById } from "@cline/db";
import { createPresignedDownloadUrl, readStoredObject, usesLocalStorage } from "@cline/integrations";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isInlineImage(contentType: string): boolean {
  return /^image\/(png|jpe?g|gif|webp|avif|bmp|svg\+xml)$/i.test(contentType);
}

function mediaHeaders(contentType: string, contentLength: number | null, inline: boolean, cacheControl = "private, max-age=300") {
  const headers = new Headers({
    "content-type": contentType || "application/octet-stream",
    "x-content-type-options": "nosniff",
    "content-security-policy": "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'",
    "content-disposition": inline ? "inline" : "attachment",
    "cache-control": cacheControl,
  });
  if (contentLength != null) headers.set("content-length", String(contentLength));
  return headers;
}

function serveBytes(body: Buffer, contentType: string, cacheControl?: string) {
  return new Response(Uint8Array.from(body), {
    status: 200,
    headers: mediaHeaders(contentType, body.byteLength, isInlineImage(contentType), cacheControl),
  });
}

async function serveOriginal(media: { objectKey: string; contentType: string }, cached?: Buffer) {
  if (cached) return serveBytes(cached, media.contentType);
  if (usesLocalStorage()) {
    const stored = await readStoredObject(media.objectKey);
    if (!stored) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return new Response(stored.body, {
      status: 200,
      headers: mediaHeaders(media.contentType || stored.contentType || "application/octet-stream", stored.contentLength, isInlineImage(media.contentType)),
    });
  }
  const url = await createPresignedDownloadUrl(media.objectKey);
  return NextResponse.redirect(url);
}

async function serveThumbnail(media: { objectKey: string; contentType: string }) {
  try {
    const existing = await readStoredObject(thumbnailObjectKey(media.objectKey));
    if (existing) {
      return new Response(existing.body, {
        status: 200,
        headers: mediaHeaders(THUMBNAIL_CONTENT_TYPE, existing.contentLength, true, "private, max-age=86400"),
      });
    }
  } catch {
    // Fall through to lazy generation.
  }

  if (!isThumbnailableImage(media.contentType)) return serveOriginal(media);

  try {
    const original = await readStoredObject(media.objectKey);
    if (!original) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const body = await bufferStoredObject(original);
    try {
      const thumbnail = await storeMediaThumbnail(media.objectKey, body);
      if (thumbnail) return serveBytes(thumbnail, THUMBNAIL_CONTENT_TYPE, "private, max-age=86400");
    } catch {
      // Serve the original when generation or cache write fails.
    }
    return serveOriginal(media, body);
  } catch {
    return serveOriginal(media);
  }
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const media = await findMediaById(id);
  if (!media || media.deletedAt) return NextResponse.json({ error: "File removed" }, { status: media ? 410 : 404 });

  const wantThumb = new URL(request.url).searchParams.get("thumb") === "1";
  if (wantThumb && media.contentType.startsWith("image/")) {
    return serveThumbnail(media);
  }
  return serveOriginal(media);
}
