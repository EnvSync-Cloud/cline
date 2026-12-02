import { getSession } from "@/lib/auth";
import { storeMediaThumbnail } from "@/lib/media-thumbnails";
import { findMediaById } from "@cline/db";
import { validateWorkspaceImage } from "@cline/helpers";
import { BLOB_KEY_PREFIX, uploadStoredObject } from "@cline/integrations";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_FILE_BYTES = 25 * 1024 * 1024;

function normalizedType(value: string | null | undefined): string {
  return (value ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const media = await findMediaById(id);
  if (!media) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if ("deletedAt" in media && media.deletedAt) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Editor blobs are content-addressed (the key is the SHA-256 of the bytes, checked below), so any
  // signed-in member may upload the matching bytes. Everything else stays owner/admin only.
  const contentAddressed = media.objectKey.startsWith(BLOB_KEY_PREFIX);
  const isOwner = media.uploadedBy === session.user.id;
  const isAdmin = session.user.role === "admin";
  if (!contentAddressed && !isOwner && !isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const requestType = normalizedType(request.headers.get("content-type"));
  const recordedType = normalizedType(media.contentType);
  if (requestType && recordedType && requestType !== recordedType) {
    return NextResponse.json({ error: "Content-Type does not match the reserved upload." }, { status: 400 });
  }

  const body = Buffer.from(await request.arrayBuffer());
  const byteSize = body.byteLength;
  if (media.byteSize != null && byteSize > media.byteSize) {
    return NextResponse.json({ error: "File is larger than the reserved size." }, { status: 400 });
  }

  if (contentAddressed) {
    const digest = createHash("sha256").update(body).digest("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    if (digest !== media.objectKey.slice(BLOB_KEY_PREFIX.length)) {
      return NextResponse.json({ error: "Uploaded bytes do not match the blob id." }, { status: 400 });
    }
  }

  try {
    if (media.ownerType === "workspace") {
      validateWorkspaceImage({ contentType: media.contentType, byteSize });
    } else if (byteSize > MAX_FILE_BYTES) {
      return NextResponse.json({ error: "File exceeds the 25MB limit" }, { status: 400 });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid upload";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    await uploadStoredObject({
      objectKey: media.objectKey,
      contentType: media.contentType,
      body,
    });
    if (media.contentType.startsWith("image/")) {
      try {
        await storeMediaThumbnail(media.objectKey, body);
      } catch {
        // Thumbnail generation must never fail the original upload.
      }
    }
    return new NextResponse(null, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not store the upload";
    const status = message.includes("not configured") ? 503 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
