import { uploadStoredObject, type StoredObject } from "@cline/integrations";
import sharp from "sharp";

export const THUMBNAIL_CONTENT_TYPE = "image/webp";
export const THUMBNAIL_MAX_EDGE = 200;
export const THUMBNAIL_QUALITY = 75;

const RASTER_IMAGE = /^image\/(png|jpe?g|gif|webp|avif|bmp|tiff)$/i;

/** Derived object key for a 200px WebP thumbnail. No database row is created. */
export function thumbnailObjectKey(objectKey: string): string {
  return `thumbs/${objectKey}.webp`;
}

export function isThumbnailableImage(contentType: string | null | undefined): boolean {
  const type = (contentType ?? "").split(";")[0]?.trim() ?? "";
  return RASTER_IMAGE.test(type);
}

export async function bufferStoredObject(stored: StoredObject): Promise<Buffer> {
  return Buffer.from(await new Response(stored.body).arrayBuffer());
}

/** Resize to a max 200px WebP. `pages: 1` keeps the first frame of animated GIF/WebP. Returns null for SVG, PDF, or corrupt bytes. */
export async function generateMediaThumbnail(body: Buffer): Promise<Buffer | null> {
  try {
    return await sharp(body, { pages: 1 })
      .resize(THUMBNAIL_MAX_EDGE, THUMBNAIL_MAX_EDGE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: THUMBNAIL_QUALITY })
      .toBuffer();
  } catch {
    return null;
  }
}

export async function storeMediaThumbnail(objectKey: string, body: Buffer): Promise<Buffer | null> {
  const thumbnail = await generateMediaThumbnail(body);
  if (!thumbnail) return null;
  await uploadStoredObject({
    objectKey: thumbnailObjectKey(objectKey),
    contentType: THUMBNAIL_CONTENT_TYPE,
    body: thumbnail,
  });
  return thumbnail;
}
