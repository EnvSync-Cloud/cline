import { PutObjectCommand, GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getEnv, WORKSPACE_MEDIA_OWNER_ID, type MediaOwnerType } from "@cline/config";
import { getDb, mediaObjects } from "@cline/db";
import { validateWorkspaceImage } from "@cline/helpers";
import { randomUUID } from "node:crypto";

export type PresignedUpload = {
  id: string;
  uploadUrl: string;
  objectKey: string;
  headers: Record<string, string>;
};

function client(): S3Client | null {
  const env = getEnv();
  if (!env.R2_ENDPOINT || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET_NAME) return null;
  return new S3Client({
    region: "auto",
    endpoint: env.R2_ENDPOINT,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
  });
}

function objectKey(ownerType: MediaOwnerType, ownerId: string, fileName?: string) {
  const safe = (fileName ?? "file").replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 80) || "file";
  return `${ownerType}/${ownerId}/${randomUUID()}-${safe}`;
}

export async function createPresignedUploadUrl(input: {
  contentType: string;
  ownerType: MediaOwnerType;
  ownerId: string;
  byteSize?: number | null;
  fileName?: string;
  uploadedBy?: string | null;
}): Promise<PresignedUpload> {
  const env = getEnv();
  const s3 = client();
  if (!s3) throw new Error("Cloudflare R2 is not configured");
  if (!input.contentType) throw new Error("contentType is required");
  const ownerId = input.ownerType === "workspace" ? WORKSPACE_MEDIA_OWNER_ID : input.ownerId;
  if (input.ownerType === "workspace") validateWorkspaceImage({ contentType: input.contentType, byteSize: input.byteSize });
  else if (input.byteSize && input.byteSize > 25 * 1024 * 1024) throw new Error("File exceeds the 25MB limit");
  const key = objectKey(input.ownerType, ownerId, input.fileName);
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: key,
      ContentType: input.contentType,
    }),
    { expiresIn: 600 },
  );
  const [media] = await getDb()
    .insert(mediaObjects)
    .values({
      objectKey: key,
      contentType: input.contentType,
      byteSize: input.byteSize ?? null,
      ownerType: input.ownerType,
      ownerId,
      uploadedBy: input.uploadedBy ?? null,
    })
    .returning();
  if (!media) throw new Error("Failed to record the upload");
  return {
    id: media.id,
    uploadUrl,
    objectKey: key,
    headers: { "content-type": input.contentType },
  };
}

export async function createPresignedDownloadUrl(objectKey: string): Promise<string> {
  const env = getEnv();
  if (env.R2_PUBLIC_BASE_URL) {
    const base = env.R2_PUBLIC_BASE_URL.replace(/\/$/, "");
    return `${base}/${objectKey.split("/").map(encodeURIComponent).join("/")}`;
  }
  const s3 = client();
  if (!s3) throw new Error("Cloudflare R2 is not configured");
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: env.R2_BUCKET_NAME, Key: objectKey }), { expiresIn: 300 });
}
