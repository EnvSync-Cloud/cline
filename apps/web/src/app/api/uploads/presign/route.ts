import { getSession } from "@/lib/auth";
import { createPresignedUploadUrl, recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as {
    contentType?: string;
    ownerType?: "doc" | "issue";
    ownerId?: string;
    byteSize?: number;
    fileName?: string;
  } | null;
  if (!body?.contentType || (body.ownerType !== "doc" && body.ownerType !== "issue") || !body.ownerId) {
    return NextResponse.json({ error: "contentType, ownerType, and ownerId are required" }, { status: 400 });
  }
  try {
    const upload = await createPresignedUploadUrl({
      contentType: body.contentType,
      ownerType: body.ownerType,
      ownerId: body.ownerId,
      byteSize: body.byteSize,
      fileName: body.fileName,
      uploadedBy: session.user.id,
    });
    await recordAudit({
      actorId: session.user.id,
      action: "media.presigned",
      entityType: body.ownerType,
      entityId: body.ownerId,
      metadata: { objectKey: upload.objectKey, contentType: body.contentType },
    });
    return NextResponse.json(upload);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not prepare the upload";
    const status = message.includes("not configured") ? 503 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
