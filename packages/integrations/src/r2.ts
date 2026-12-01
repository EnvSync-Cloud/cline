// TODO: Cloudflare R2 S3-compatible client & presigned upload URL generator.
// - Browser uploads directly to R2 via presigned PUT URLs from Next.js API routes.
// - Object keys are persisted in Postgres (`media_objects`) keyed to the owning doc or issue.
// Left for local Grok CLI TeachX. Do not implement the R2 client or presigning here.

export type PresignedUploadStub = null;

export async function createPresignedUploadUrl(_input: {
  contentType: string;
  ownerType: "doc" | "issue";
  ownerId: string;
}): Promise<PresignedUploadStub> {
  throw new Error("Not implemented: Cloudflare R2 presigned upload URL generator");
}
