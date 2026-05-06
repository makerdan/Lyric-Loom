/**
 * Thumbnail generation utility.
 *
 * Produces a 256-px JPEG thumbnail from raw image bytes and stores it in
 * object storage under its own key, separate from the full-resolution asset.
 */
import sharp from "sharp";
import { ObjectStorageService } from "./objectStorage";

const THUMB_SIZE = 256;

/**
 * Resize `imageBuffer` to a 256 × 256 cover JPEG and upload it to object
 * storage.  Returns the `/objects/…` storage key for the thumbnail, or `null`
 * if thumbnail generation fails (callers should fall back to the full-res key).
 */
export async function generateAndStoreThumbnail(
  imageBuffer: Buffer,
  objectStorage: ObjectStorageService,
  log?: { error: (obj: unknown, msg: string) => void },
): Promise<string | null> {
  let thumbBuffer: Buffer;
  try {
    thumbBuffer = await sharp(imageBuffer)
      .resize(THUMB_SIZE, THUMB_SIZE, { fit: "cover", withoutEnlargement: false })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
  } catch (err) {
    log?.error({ err }, "thumbnail: sharp resize failed");
    return null;
  }

  try {
    const uploadURL = await objectStorage.getObjectEntityUploadURL();
    const putResp = await fetch(uploadURL, {
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      body: thumbBuffer,
    });
    if (!putResp.ok) {
      throw new Error(`signed PUT failed: ${putResp.status}`);
    }
    return objectStorage.normalizeObjectEntityPath(uploadURL);
  } catch (err) {
    log?.error({ err }, "thumbnail: storage upload failed");
    return null;
  }
}
