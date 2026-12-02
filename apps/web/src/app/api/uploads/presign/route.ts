import { getSession } from "@/lib/auth";
import { createPresignedUploadUrl, recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = z
    .object({
      contentType: z.string().min(1),
      ownerType: z.enum(["doc", "issue", "workspace"]),
      ownerId: z.string().min(1),
      byteSize: z.number().int().nonnegative().optional(),
      fileName: z.string().optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "contentType, ownerType, and ownerId are required" }, { status: 400 });
  if (parsed.data.ownerType === "workspace" && session.user.role !== "admin") {
    return NextResponse.json({ error: "Only an admin can change the workspace logo" }, { status: 403 });
  }
  const body = parsed.data;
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
