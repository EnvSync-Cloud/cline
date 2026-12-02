import { DeleteObjectCommand, PutObjectCommand, GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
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

const DEFAULT_R2_BUCKET_NAME = "cline-media";

type ResolvedR2 = {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

function resolveR2Config(): ResolvedR2 | null {
  const env = getEnv();
  if (!env.R2_ENDPOINT || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET_NAME) return null;

  let endpoint = env.R2_ENDPOINT.trim();
  let bucket = env.R2_BUCKET_NAME;
  try {
    const url = new URL(endpoint);
    const pathSegment = url.pathname.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean)[0] ?? "";
    endpoint = url.origin;
    if (pathSegment && bucket === DEFAULT_R2_BUCKET_NAME) {
      bucket = pathSegment;
    }
  } catch {
    // Keep the raw endpoint when it is not a parseable URL.
  }

  return {
    endpoint,
    bucket,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  };
}

function client(): S3Client | null {
  const resolved = resolveR2Config();
  if (!resolved) return null;
  return new S3Client({
    region: "auto",
    endpoint: resolved.endpoint,
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: resolved.accessKeyId,
      secretAccessKey: resolved.secretAccessKey,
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
  const resolved = resolveR2Config();
  const s3 = client();
  if (!resolved || !s3) throw new Error("Cloudflare R2 is not configured");
  if (!input.contentType) throw new Error("contentType is required");
  const ownerId = input.ownerType === "workspace" ? WORKSPACE_MEDIA_OWNER_ID : input.ownerId;
  if (input.ownerType === "workspace") validateWorkspaceImage({ contentType: input.contentType, byteSize: input.byteSize });
  else if (input.byteSize && input.byteSize > 25 * 1024 * 1024) throw new Error("File exceeds the 25MB limit");
  const key = objectKey(input.ownerType, ownerId, input.fileName);
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: resolved.bucket,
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
      sizeBytes: input.byteSize ?? null,
      mime: input.contentType,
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

export async function uploadStoredObject(input: {
  objectKey: string;
  contentType: string;
  body: Buffer | Uint8Array | ArrayBuffer;
}): Promise<void> {
  const resolved = resolveR2Config();
  const s3 = client();
  if (!resolved || !s3) throw new Error("Cloudflare R2 is not configured");
  const body = input.body instanceof ArrayBuffer ? Buffer.from(input.body) : input.body;
  await s3.send(
    new PutObjectCommand({
      Bucket: resolved.bucket,
      Key: input.objectKey,
      ContentType: input.contentType,
      Body: body,
    }),
  );
}

export async function deleteStoredObject(objectKey: string): Promise<{ deleted: boolean; skipped: boolean }> {
  const resolved = resolveR2Config();
  const s3 = client();
  if (!resolved || !s3) return { deleted: false, skipped: true };
  await s3.send(new DeleteObjectCommand({ Bucket: resolved.bucket, Key: objectKey }));
  return { deleted: true, skipped: false };
}

export async function createPresignedDownloadUrl(objectKey: string): Promise<string> {
  const env = getEnv();
  if (env.R2_PUBLIC_BASE_URL) {
    const base = env.R2_PUBLIC_BASE_URL.replace(/\/$/, "");
    return `${base}/${objectKey.split("/").map(encodeURIComponent).join("/")}`;
  }
  const resolved = resolveR2Config();
  const s3 = client();
  if (!resolved || !s3) throw new Error("Cloudflare R2 is not configured");
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: resolved.bucket, Key: objectKey }), { expiresIn: 300 });
}
