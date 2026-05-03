import { Router, type IRouter, type Request, type Response } from "express";
import { Readable } from "stream";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { db, coverArtAssets } from "@workspace/db";
import { ObjectStorageService, ObjectNotFoundError } from "../lib/objectStorage";
import { requireAuth } from "../middleware/requireAuth";

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();

const RequestUploadBody = z.object({
  name: z.string().min(1).max(255),
  size: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024),
  contentType: z.enum(["image/png", "image/jpeg", "image/webp"]),
});

/**
 * POST /storage/uploads/request-url — request a presigned PUT URL.
 * Auth required. Caller uploads bytes directly to the returned URL.
 */
router.post("/storage/uploads/request-url", requireAuth, async (req: Request, res: Response) => {
  const parsed = RequestUploadBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid upload metadata", issues: parsed.error.issues });
    return;
  }
  try {
    const uploadURL = await objectStorageService.getObjectEntityUploadURL();
    const objectPath = objectStorageService.normalizeObjectEntityPath(uploadURL);
    res.json({ uploadURL, objectPath });
  } catch (err) {
    req.log.error({ err }, "Error generating upload URL");
    res.status(500).json({ error: "Failed to generate upload URL" });
  }
});

/**
 * GET /storage/objects/* — serve an uploaded/generated cover-art object.
 * Auth required. We do not yet ACL by user (any signed-in user that knows
 * the object id can read); cover-art-assets table enforces ownership for
 * listing and deletion, and object IDs are unguessable UUIDs.
 */
router.get("/storage/objects/*path", requireAuth, async (req: Request, res: Response) => {
  try {
    const raw = req.params.path as string | string[];
    const wildcardPath = Array.isArray(raw) ? raw.join("/") : raw;
    const objectPath = `/objects/${wildcardPath}`;

    // Authorization: only allow callers to read storage keys they own
    // (i.e. that exist in cover_art_assets with their userId and are not
    // soft-deleted). Private objects are otherwise unreadable.
    const [owned] = await db
      .select({ id: coverArtAssets.id })
      .from(coverArtAssets)
      .where(
        and(
          eq(coverArtAssets.storageKey, objectPath),
          eq(coverArtAssets.userId, req.userId!),
          isNull(coverArtAssets.deletedAt),
        ),
      )
      .limit(1);
    if (!owned) {
      // Also accept thumb_storage_key matches (currently same as storageKey,
      // but kept distinct for future server-side thumbnailing).
      const [ownedThumb] = await db
        .select({ id: coverArtAssets.id })
        .from(coverArtAssets)
        .where(
          and(
            eq(coverArtAssets.thumbStorageKey, objectPath),
            eq(coverArtAssets.userId, req.userId!),
            isNull(coverArtAssets.deletedAt),
          ),
        )
        .limit(1);
      if (!ownedThumb) {
        res.status(404).json({ error: "Object not found" });
        return;
      }
    }

    const objectFile = await objectStorageService.getObjectEntityFile(objectPath);
    const response = await objectStorageService.downloadObject(objectFile);

    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));

    if (response.body) {
      const nodeStream = Readable.fromWeb(response.body as ReadableStream<Uint8Array>);
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (err) {
    if (err instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "Object not found" });
      return;
    }
    req.log.error({ err }, "Error serving object");
    res.status(500).json({ error: "Failed to serve object" });
  }
});

export default router;
