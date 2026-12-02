import { getSession } from "@/lib/auth";
import { MAX_CUSTOM_EMOJI_BYTES, MEDIA_OWNER_TYPES } from "@cline/config";
import { createPresignedUploadUrl, isValidBlobId, recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = z
    .object({
      contentType: z.string().min(1),
      ownerType: z.enum(MEDIA_OWNER_TYPES),
      ownerId: z.string().min(1),
      byteSize: z.number().int().nonnegative().optional(),
      fileName: z.string().optional(),
      purpose: z.enum(["logo", "avatar", "emoji"]).optional(),
      blobId: z.string().min(16).max(128).optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "contentType, ownerType, and ownerId are required" }, { status: 400 });
  const purpose = parsed.data.purpose ?? (parsed.data.ownerType === "workspace" ? "logo" : "file");
  if ((purpose === "logo" || purpose === "emoji") && session.user.role !== "admin") {
    return NextResponse.json({ error: "Only an admin can upload that." }, { status: 403 });
  }
  if (purpose === "emoji" && (parsed.data.byteSize == null || parsed.data.byteSize > MAX_CUSTOM_EMOJI_BYTES)) {
    return NextResponse.json({ error: "Custom emoji must be 128KB or smaller." }, { status: 400 });
  }
  const body = parsed.data;
  if (body.blobId && !isValidBlobId(body.blobId)) return NextResponse.json({ error: "Invalid blob id" }, { status: 400 });
  if (body.blobId && (purpose !== "file" || body.ownerType === "workspace")) return NextResponse.json({ error: "Blob ids are only for document and issue files." }, { status: 400 });
  try {
    const upload = await createPresignedUploadUrl({
      contentType: body.contentType,
      ownerType: body.ownerType,
      ownerId: body.ownerId,
      byteSize: body.byteSize,
      fileName: body.fileName,
      uploadedBy: session.user.id,
      blobId: body.blobId,
    });
    await recordAudit({
      actorId: session.user.id,
      action: "media.presigned",
      entityType: body.ownerType,
      entityId: body.ownerId,
      metadata: { objectKey: upload.objectKey, contentType: body.contentType },
    });
    return NextResponse.json({
      ...upload,
      uploadUrl: `/api/uploads/${upload.id}`,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not prepare the upload";
    const status = message.includes("not configured") ? 503 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
