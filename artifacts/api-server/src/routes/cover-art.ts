/**
 * Cover Art Studio routes.
 *
 * Endpoints (all under /cover-art unless noted):
 *   GET    /cover-art/models                        — list models the caller can use
 *   GET    /cover-art/assets                        — paginated cover library (folder/unfoldered filter)
 *   POST   /cover-art/assets                        — register an uploaded cover (after presigned PUT)
 *   DELETE /cover-art/assets/:id                    — soft delete
 *   PATCH  /cover-art/assets/:id/overwrite          — replace stored file in-place
 *   PUT    /cover-art/assets/:id/folder             — assign (or remove) folder membership
 *   POST   /cover-art/generate                      — AI generate (gated, refunded on failure)
 *   POST   /cover-art/lyric-prompt                  — lyrics → prompt (cheap, ungated)
 *   GET    /cover-art/folders                       — list user folders
 *   POST   /cover-art/folders                       — create folder
 *   DELETE /cover-art/folders/:id                   — delete folder (images unaffected)
 *   GET    /cover-art/branches/:branchId/cover      — read branch attachment
 *   PUT    /cover-art/branches/:branchId/cover      — attach asset to branch
 *   DELETE /cover-art/branches/:branchId/cover      — detach
 *
 * AI generation gates the `cover_art` feature/counter via `planGate` and
 * refunds via `refundQuotaIfConsumed` on any non-success path.
 */
import { Router, type IRouter, type Request, type Response } from "express";
import { z } from "zod";
import { and, eq, desc, isNull, lt, count } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  coverArtAssets,
  branchCovers,
  songBranches,
  savedSongs,
  coverArtFolders,
  coverArtAssetFolders,
} from "@workspace/db";
import { requireAuth } from "../middleware/requireAuth";
import { isAdminUser } from "../middleware/requireAdmin";
import { planGate, refundQuotaIfConsumed } from "../middleware/planGate";
import { validateBody, validateParams, validateQuery } from "../middleware/validate";
import { resolvePlan } from "../lib/billing-service";
import { ObjectStorageService } from "../lib/objectStorage";
import { generateAndStoreThumbnail } from "../lib/thumbnail";
import { COVER_ART_MODELS, getCoverArtModel, modelAllowedForTier } from "../lib/cover-art-models";
import {
  generateCoverArt,
  editCoverArt,
  PoeImageUnavailableError,
  PoeImageGenerationError,
  type EditOperation,
} from "../lib/poe-image";
import { EDIT_CAPABILITY_FALLBACK, type CoverArtCapability } from "../lib/cover-art-models";

const router: IRouter = Router();
const objectStorage = new ObjectStorageService();
router.use(requireAuth);

/* ----- helpers ----- */

function buildAssetView(row: typeof coverArtAssets.$inferSelect) {
  return {
    id: row.id,
    storageKey: row.storageKey,
    url: storageKeyToUrl(row.storageKey),
    thumbUrl: row.thumbStorageKey
      ? storageKeyToUrl(row.thumbStorageKey)
      : storageKeyToUrl(row.storageKey),
    mimeType: row.mimeType,
    width: row.width,
    height: row.height,
    sourceType: row.sourceType,
    parentAssetId: row.parentAssetId,
    modelId: row.modelId,
    prompt: row.prompt,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Normalize a stored object path (`/objects/abc...`) to a same-origin URL the browser can fetch. */
function storageKeyToUrl(storageKey: string): string {
  if (storageKey.startsWith("/objects/")) {
    return `/api/storage${storageKey}`;
  }
  return storageKey;
}

async function assertOwnsAsset(userId: string, assetId: number) {
  const [row] = await db
    .select()
    .from(coverArtAssets)
    .where(
      and(
        eq(coverArtAssets.id, assetId),
        eq(coverArtAssets.userId, userId),
        isNull(coverArtAssets.deletedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

async function assertOwnsBranch(userId: string, branchId: number) {
  const [row] = await db
    .select({ branchId: songBranches.id, songId: savedSongs.id })
    .from(songBranches)
    .innerJoin(savedSongs, eq(songBranches.songId, savedSongs.id))
    .where(and(eq(songBranches.id, branchId), eq(savedSongs.userId, userId)))
    .limit(1);
  return row ?? null;
}

/* ----- GET /cover-art/models ----- */

router.get("/cover-art/models", async (req: Request, res: Response) => {
  if (isAdminUser(req.userId!)) {
    const models = COVER_ART_MODELS.map((m) => ({
      id: m.id,
      displayName: m.displayName,
      provider: m.provider,
      capabilities: m.capabilities,
      nativeAspectRatios: m.nativeAspectRatios,
      costCredits: m.costCredits,
      minPlanTier: m.minPlanTier,
      allowed: true,
      description: m.description,
    }));
    res.json({ models, tier: "admin" });
    return;
  }
  const plan = await resolvePlan(req.userId!);
  const models = COVER_ART_MODELS.map((m) => ({
    id: m.id,
    displayName: m.displayName,
    provider: m.provider,
    capabilities: m.capabilities,
    nativeAspectRatios: m.nativeAspectRatios,
    costCredits: m.costCredits,
    minPlanTier: m.minPlanTier,
    allowed: modelAllowedForTier(m, plan.tier),
    description: m.description,
  }));
  res.json({ models, tier: plan.tier });
});

/* ----- GET /cover-art/assets ----- */

const ListAssetsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(40),
  cursor: z.coerce.number().int().positive().optional(),
  folderId: z.coerce.number().int().positive().optional(),
  unfoldered: z.coerce.number().int().optional(),
});

router.get(
  "/cover-art/assets",
  validateQuery(ListAssetsQuery),
  async (req: Request, res: Response) => {
    const { limit, cursor, folderId, unfoldered } = req.query as unknown as z.infer<
      typeof ListAssetsQuery
    >;
    const conditions = [eq(coverArtAssets.userId, req.userId!), isNull(coverArtAssets.deletedAt)];
    if (cursor) conditions.push(lt(coverArtAssets.id, cursor));

    if (folderId) {
      // Only assets assigned to the given folder.
      const rows = await db
        .select({ asset: coverArtAssets })
        .from(coverArtAssets)
        .innerJoin(
          coverArtAssetFolders,
          and(
            eq(coverArtAssetFolders.assetId, coverArtAssets.id),
            eq(coverArtAssetFolders.folderId, folderId),
          ),
        )
        .where(and(...conditions))
        .orderBy(desc(coverArtAssets.id))
        .limit(limit + 1);
      const hasMore = rows.length > limit;
      const items = rows.slice(0, limit).map((r) => buildAssetView(r.asset));
      res.json({ items, nextCursor: hasMore ? items[items.length - 1]!.id : null });
      return;
    }

    if (unfoldered) {
      // Only assets not assigned to any folder.
      const rows = await db
        .select({ asset: coverArtAssets })
        .from(coverArtAssets)
        .leftJoin(coverArtAssetFolders, eq(coverArtAssetFolders.assetId, coverArtAssets.id))
        .where(and(...conditions, isNull(coverArtAssetFolders.assetId)))
        .orderBy(desc(coverArtAssets.id))
        .limit(limit + 1);
      const hasMore = rows.length > limit;
      const items = rows.slice(0, limit).map((r) => buildAssetView(r.asset));
      res.json({ items, nextCursor: hasMore ? items[items.length - 1]!.id : null });
      return;
    }

    const rows = await db
      .select()
      .from(coverArtAssets)
      .where(and(...conditions))
      .orderBy(desc(coverArtAssets.id))
      .limit(limit + 1);
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map(buildAssetView);
    res.json({
      items,
      nextCursor: hasMore ? items[items.length - 1]!.id : null,
    });
  },
);

/* ----- POST /cover-art/assets — register an uploaded cover ----- */

const RegisterAssetBody = z.object({
  uploadURL: z.string().url(),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  prompt: z.string().max(2000).optional(),
  parentAssetId: z.number().int().positive().optional(),
  sourceType: z.enum(["upload", "edited"]).default("upload"),
});

router.post(
  "/cover-art/assets",
  validateBody(RegisterAssetBody),
  async (req: Request, res: Response) => {
    const body = req.body as z.infer<typeof RegisterAssetBody>;
    const objectPath = objectStorage.normalizeObjectEntityPath(body.uploadURL);
    if (!objectPath.startsWith("/objects/")) {
      res.status(400).json({ error: "Invalid uploadURL — does not point at our private bucket." });
      return;
    }

    // Generate a compressed 256 px thumbnail from the uploaded image.
    let thumbStorageKey: string = objectPath;
    try {
      const file = await objectStorage.getObjectEntityFile(objectPath);
      const [contents] = await file.download();
      const thumb = await generateAndStoreThumbnail(contents, objectStorage, req.log);
      if (thumb) thumbStorageKey = thumb;
    } catch (err) {
      req.log.error({ err }, "cover-art upload: thumbnail generation failed, using original");
    }

    const [row] = await db
      .insert(coverArtAssets)
      .values({
        userId: req.userId!,
        storageKey: objectPath,
        thumbStorageKey,
        mimeType: body.mimeType,
        width: body.width,
        height: body.height,
        sourceType: body.sourceType ?? "upload",
        parentAssetId: body.parentAssetId,
        prompt: body.prompt,
      })
      .returning();
    res.status(201).json(buildAssetView(row!));
  },
);

/* ----- DELETE /cover-art/assets/:id ----- */

const AssetIdParams = z.object({ id: z.coerce.number().int().positive() });

router.delete(
  "/cover-art/assets/:id",
  validateParams(AssetIdParams),
  async (req: Request, res: Response) => {
    const { id } = req.params as unknown as z.infer<typeof AssetIdParams>;
    const owned = await assertOwnsAsset(req.userId!, id);
    if (!owned) {
      res.status(404).json({ error: "Cover art not found." });
      return;
    }
    await db.update(coverArtAssets).set({ deletedAt: new Date() }).where(eq(coverArtAssets.id, id));
    res.status(204).end();
  },
);

/* ----- POST /cover-art/generate ----- */

const GenerateBody = z.object({
  modelId: z.string().min(1),
  prompt: z.string().min(3).max(2000),
  aspectRatio: z
    .string()
    .regex(/^\d+:\d+$/)
    .default("1:1"),
});

router.post(
  "/cover-art/generate",
  validateBody(GenerateBody),
  planGate({
    feature: "cover_art",
    // Per-model credit weighting: premium models cost more cover_art units.
    weight: (req) => {
      const id = (req.body as { modelId?: string } | undefined)?.modelId;
      const m = id ? getCoverArtModel(id) : undefined;
      return m?.costCredits ?? 1;
    },
  }),
  async (req: Request, res: Response) => {
    const body = req.body as z.infer<typeof GenerateBody>;
    const model = getCoverArtModel(body.modelId);
    if (!model) {
      await refundQuotaIfConsumed(req, { route: "/cover-art/generate", reason: "unknown_model" });
      res.status(400).json({ error: `Unknown model: ${body.modelId}` });
      return;
    }
    if (!isAdminUser(req.userId!)) {
      const plan = await resolvePlan(req.userId!);
      if (!modelAllowedForTier(model, plan.tier)) {
        await refundQuotaIfConsumed(req, {
          route: "/cover-art/generate",
          reason: "model_not_allowed",
        });
        res.status(402).json({
          code: "model_not_allowed",
          message: `Model ${model.displayName} requires the ${model.minPlanTier} plan.`,
          feature: "cover_art",
          planRequired: model.minPlanTier,
          upgradeUrl: "/billing",
        });
        return;
      }
    }
    if (!model.capabilities.includes("generate")) {
      await refundQuotaIfConsumed(req, {
        route: "/cover-art/generate",
        reason: "no_generate_capability",
      });
      res.status(400).json({ error: `${model.displayName} does not support generation.` });
      return;
    }

    let bytes;
    try {
      bytes = await generateCoverArt({
        poeBot: model.poeBot,
        prompt: body.prompt,
        aspectRatio: body.aspectRatio,
      });
    } catch (err) {
      await refundQuotaIfConsumed(req, {
        route: "/cover-art/generate",
        reason:
          err instanceof PoeImageUnavailableError ? "provider_unconfigured" : "provider_error",
      });
      if (err instanceof PoeImageUnavailableError) {
        res.status(503).json({ error: err.message });
        return;
      }
      const detail =
        err instanceof PoeImageGenerationError ? err.message : "Image generation failed.";
      req.log.error({ err }, "cover-art generation failed");
      res.status(502).json({ error: detail });
      return;
    }

    // Upload bytes to App Storage via signed PUT URL, then generate thumbnail.
    let storageKey: string;
    try {
      const uploadURL = await objectStorage.getObjectEntityUploadURL();
      const putResp = await fetch(uploadURL, {
        method: "PUT",
        headers: { "Content-Type": bytes.mimeType },
        body: bytes.buffer,
      });
      if (!putResp.ok) {
        throw new Error(`signed PUT failed: ${putResp.status}`);
      }
      storageKey = objectStorage.normalizeObjectEntityPath(uploadURL);
    } catch (err) {
      await refundQuotaIfConsumed(req, {
        route: "/cover-art/generate",
        reason: "storage_upload_failed",
      });
      req.log.error({ err }, "cover-art storage upload failed");
      res.status(502).json({ error: "Failed to store generated image." });
      return;
    }

    // Generate compressed 256 px thumbnail (best-effort; fall back to full-res key).
    const imageBuffer = Buffer.isBuffer(bytes.buffer)
      ? bytes.buffer
      : Buffer.from(bytes.buffer as ArrayBuffer);
    const thumbStorageKey =
      (await generateAndStoreThumbnail(imageBuffer, objectStorage, req.log)) ?? storageKey;

    let row;
    try {
      [row] = await db
        .insert(coverArtAssets)
        .values({
          userId: req.userId!,
          storageKey,
          thumbStorageKey,
          mimeType: bytes.mimeType,
          sourceType: "generated",
          modelId: model.id,
          prompt: body.prompt,
          costCredits: model.costCredits,
        })
        .returning();
    } catch (err) {
      // We already paid for the bytes (provider + storage write), but the
      // user has no DB record to show for it — refund the quota so they
      // aren't double-charged.
      await refundQuotaIfConsumed(req, {
        route: "/cover-art/generate",
        reason: "db_insert_failed",
      });
      req.log.error({ err }, "cover-art db insert failed");
      res.status(500).json({ error: "Failed to record cover art." });
      return;
    }
    res.status(201).json(buildAssetView(row!));
  },
);

/* ----- POST /cover-art/edit ----- */

const EditBody = z.object({
  assetId: z.number().int().positive(),
  operation: z.enum(["bg-swap", "upscale", "style-transfer"]),
  prompt: z.string().max(2000).default(""),
  modelId: z.string().optional(),
});

const OP_TO_CAPABILITY: Record<string, CoverArtCapability> = {
  "bg-swap": "bg-removal",
  upscale: "upscale",
  "style-transfer": "style-transfer",
};

router.post(
  "/cover-art/edit",
  validateBody(EditBody),
  planGate({
    feature: "cover_art",
    // Charge based on the model that will actually run — resolving fallback
    // here mirrors exactly what the handler does so quota always matches cost.
    weight: (req) => {
      const body = req.body as { modelId?: string; operation?: string } | undefined;
      const specifiedId = body?.modelId;
      const specifiedModel = specifiedId ? getCoverArtModel(specifiedId) : undefined;
      if (specifiedModel) return specifiedModel.costCredits;
      // Mirror the fallback chain used in the handler.
      const opStr = body?.operation ?? "";
      const cap = OP_TO_CAPABILITY[opStr] ?? ("edit" as CoverArtCapability);
      const fallbackId = EDIT_CAPABILITY_FALLBACK[cap] ?? EDIT_CAPABILITY_FALLBACK["edit"];
      const fallbackModel = getCoverArtModel(fallbackId);
      return fallbackModel?.costCredits ?? 1;
    },
  }),
  async (req: Request, res: Response) => {
    const body = req.body as z.infer<typeof EditBody>;

    const sourceAsset = await assertOwnsAsset(req.userId!, body.assetId);
    if (!sourceAsset) {
      await refundQuotaIfConsumed(req, { route: "/cover-art/edit", reason: "asset_not_found" });
      res.status(404).json({ error: "Source asset not found." });
      return;
    }

    // Resolve model: user pick → capability fallback → generic edit fallback
    const requiredCap = OP_TO_CAPABILITY[body.operation]!;
    let modelId =
      body.modelId ?? EDIT_CAPABILITY_FALLBACK[requiredCap] ?? EDIT_CAPABILITY_FALLBACK["edit"];
    let model = getCoverArtModel(modelId);
    if (!model || !model.capabilities.includes(requiredCap)) {
      modelId = EDIT_CAPABILITY_FALLBACK["edit"];
      model = getCoverArtModel(modelId);
    }
    if (!model) {
      await refundQuotaIfConsumed(req, { route: "/cover-art/edit", reason: "unknown_model" });
      res.status(400).json({ error: "No suitable model found for this operation." });
      return;
    }

    if (!isAdminUser(req.userId!)) {
      const plan = await resolvePlan(req.userId!);
      if (!modelAllowedForTier(model, plan.tier)) {
        await refundQuotaIfConsumed(req, {
          route: "/cover-art/edit",
          reason: "model_not_allowed",
        });
        res.status(402).json({
          code: "model_not_allowed",
          message: `Model ${model.displayName} requires the ${model.minPlanTier} plan.`,
          feature: "cover_art",
          planRequired: model.minPlanTier,
          upgradeUrl: "/billing",
        });
        return;
      }
    }

    // Fetch source image bytes from object storage and encode as base64.
    let sourceBase64: string;
    let sourceMime: string;
    try {
      const file = await objectStorage.getObjectEntityFile(sourceAsset.storageKey);
      const [contents] = await file.download();
      sourceBase64 = contents.toString("base64");
      sourceMime = sourceAsset.mimeType;
    } catch (err) {
      await refundQuotaIfConsumed(req, {
        route: "/cover-art/edit",
        reason: "source_download_failed",
      });
      req.log.error({ err }, "cover-art edit: failed to download source asset");
      res.status(502).json({ error: "Failed to read source image." });
      return;
    }

    let bytes;
    try {
      bytes = await editCoverArt({
        poeBot: model.poeBot,
        sourceImageBase64: sourceBase64,
        sourceMimeType: sourceMime,
        operation: body.operation as EditOperation,
        prompt: body.prompt,
      });
    } catch (err) {
      await refundQuotaIfConsumed(req, {
        route: "/cover-art/edit",
        reason:
          err instanceof PoeImageUnavailableError ? "provider_unconfigured" : "provider_error",
      });
      if (err instanceof PoeImageUnavailableError) {
        res.status(503).json({ error: err.message });
        return;
      }
      const detail = err instanceof PoeImageGenerationError ? err.message : "Image edit failed.";
      req.log.error({ err }, "cover-art edit failed");
      res.status(502).json({ error: detail });
      return;
    }

    let storageKey: string;
    try {
      const uploadURL = await objectStorage.getObjectEntityUploadURL();
      const putResp = await fetch(uploadURL, {
        method: "PUT",
        headers: { "Content-Type": bytes.mimeType },
        body: bytes.buffer,
      });
      if (!putResp.ok) throw new Error(`signed PUT failed: ${putResp.status}`);
      storageKey = objectStorage.normalizeObjectEntityPath(uploadURL);
    } catch (err) {
      await refundQuotaIfConsumed(req, {
        route: "/cover-art/edit",
        reason: "storage_upload_failed",
      });
      req.log.error({ err }, "cover-art edit storage upload failed");
      res.status(502).json({ error: "Failed to store edited image." });
      return;
    }

    // Generate compressed 256 px thumbnail (best-effort; fall back to full-res key).
    const editImageBuffer = Buffer.isBuffer(bytes.buffer)
      ? bytes.buffer
      : Buffer.from(bytes.buffer as ArrayBuffer);
    const editThumbStorageKey =
      (await generateAndStoreThumbnail(editImageBuffer, objectStorage, req.log)) ?? storageKey;

    let row;
    try {
      [row] = await db
        .insert(coverArtAssets)
        .values({
          userId: req.userId!,
          storageKey,
          thumbStorageKey: editThumbStorageKey,
          mimeType: bytes.mimeType,
          sourceType: "edited",
          parentAssetId: body.assetId,
          modelId: model.id,
          prompt: body.prompt || body.operation,
          costCredits: model.costCredits,
        })
        .returning();
    } catch (err) {
      await refundQuotaIfConsumed(req, { route: "/cover-art/edit", reason: "db_insert_failed" });
      req.log.error({ err }, "cover-art edit db insert failed");
      res.status(500).json({ error: "Failed to record edited cover art." });
      return;
    }
    res.status(201).json(buildAssetView(row!));
  },
);

/* ----- POST /cover-art/lyric-prompt ----- */

const LyricPromptBody = z.object({
  songTitle: z.string().max(200).optional(),
  styleKeywords: z.string().max(500).optional(),
  lyrics: z.string().min(10).max(20000),
});

router.post(
  "/cover-art/lyric-prompt",
  validateBody(LyricPromptBody),
  async (req: Request, res: Response) => {
    const body = req.body as z.infer<typeof LyricPromptBody>;
    // Cheap heuristic prompt builder; avoids spending an LLM call.
    // Picks visually-evocative noun/adjective tokens from the lyrics.
    const tokens = body.lyrics
      .toLowerCase()
      .replace(/\[[^\]]+\]/g, " ")
      .split(/[^a-zA-Z']+/)
      .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
    const top = Array.from(new Set(tokens)).slice(0, 8).join(", ");
    const styleHint = body.styleKeywords?.trim();
    const titleHint = body.songTitle?.split("\n")[0]?.trim();
    const parts = [
      titleHint ? `Album cover for "${titleHint}".` : "Album cover artwork.",
      styleHint ? `Music style: ${styleHint}.` : null,
      `Mood evoked by the lyrics: ${top || "introspective, moody"}.`,
      "Cinematic composition, square format, no text, high detail, professional album art.",
    ].filter(Boolean);
    res.json({ prompt: parts.join(" ") });
  },
);

const STOPWORDS = new Set([
  "this",
  "that",
  "with",
  "from",
  "they",
  "them",
  "were",
  "have",
  "been",
  "into",
  "your",
  "what",
  "when",
  "where",
  "would",
  "could",
  "should",
  "there",
  "their",
  "about",
  "just",
  "like",
  "only",
  "over",
  "than",
  "then",
  "very",
  "also",
  "because",
  "while",
  "which",
  "whose",
  "being",
  "still",
  "every",
  "gonna",
  "wanna",
  "yeah",
  "ohhh",
  "oooh",
  "verse",
  "chorus",
  "bridge",
  "outro",
  "intro",
  "pre-chorus",
  "prechorus",
]);

/* ----- PATCH /cover-art/assets/:id/overwrite ----- */

const OverwriteAssetBody = z.object({
  uploadURL: z.string().url(),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

router.patch(
  "/cover-art/assets/:id/overwrite",
  validateParams(AssetIdParams),
  validateBody(OverwriteAssetBody),
  async (req: Request, res: Response) => {
    const { id } = req.params as unknown as z.infer<typeof AssetIdParams>;
    const body = req.body as z.infer<typeof OverwriteAssetBody>;
    const owned = await assertOwnsAsset(req.userId!, id);
    if (!owned) {
      res.status(404).json({ error: "Cover art not found." });
      return;
    }
    const objectPath = objectStorage.normalizeObjectEntityPath(body.uploadURL);
    if (!objectPath.startsWith("/objects/")) {
      res.status(400).json({ error: "Invalid uploadURL — does not point at our private bucket." });
      return;
    }
    let thumbStorageKey: string = objectPath;
    try {
      const file = await objectStorage.getObjectEntityFile(objectPath);
      const [contents] = await file.download();
      const thumb = await generateAndStoreThumbnail(contents, objectStorage, req.log);
      if (thumb) thumbStorageKey = thumb;
    } catch (err) {
      req.log.error({ err }, "cover-art overwrite: thumbnail generation failed, using original");
    }
    const [row] = await db
      .update(coverArtAssets)
      .set({
        storageKey: objectPath,
        thumbStorageKey,
        mimeType: body.mimeType,
        width: body.width ?? owned.width,
        height: body.height ?? owned.height,
      })
      .where(eq(coverArtAssets.id, id))
      .returning();
    res.json(buildAssetView(row!));
  },
);

/* ----- PUT /cover-art/assets/:id/folder ----- */

const AssignFolderBody = z.object({
  folderId: z.number().int().positive().nullable(),
});

router.put(
  "/cover-art/assets/:id/folder",
  validateParams(AssetIdParams),
  validateBody(AssignFolderBody),
  async (req: Request, res: Response) => {
    const { id } = req.params as unknown as z.infer<typeof AssetIdParams>;
    const { folderId } = req.body as z.infer<typeof AssignFolderBody>;
    if (!(await assertOwnsAsset(req.userId!, id))) {
      res.status(404).json({ error: "Cover art not found." });
      return;
    }
    if (folderId === null) {
      await db.delete(coverArtAssetFolders).where(eq(coverArtAssetFolders.assetId, id));
    } else {
      const [folder] = await db
        .select()
        .from(coverArtFolders)
        .where(and(eq(coverArtFolders.id, folderId), eq(coverArtFolders.userId, req.userId!)))
        .limit(1);
      if (!folder) {
        res.status(404).json({ error: "Folder not found." });
        return;
      }
      await db.insert(coverArtAssetFolders).values({ assetId: id, folderId }).onConflictDoUpdate({
        target: coverArtAssetFolders.assetId,
        set: { folderId },
      });
    }
    res.status(204).end();
  },
);

/* ----- GET /cover-art/folders ----- */

router.get("/cover-art/folders", async (req: Request, res: Response) => {
  const folders = await db
    .select()
    .from(coverArtFolders)
    .where(eq(coverArtFolders.userId, req.userId!))
    .orderBy(desc(coverArtFolders.id));

  // Get asset counts per folder in one query (exclude soft-deleted assets).
  const counts = await db
    .select({ folderId: coverArtAssetFolders.folderId, count: count() })
    .from(coverArtAssetFolders)
    .innerJoin(coverArtAssets, eq(coverArtAssetFolders.assetId, coverArtAssets.id))
    .where(and(eq(coverArtAssets.userId, req.userId!), isNull(coverArtAssets.deletedAt)))
    .groupBy(coverArtAssetFolders.folderId);

  const countMap = new Map(counts.map((c) => [c.folderId, Number(c.count)]));

  res.json({
    folders: folders.map((f) => ({
      id: f.id,
      name: f.name,
      createdAt: f.createdAt.toISOString(),
      count: countMap.get(f.id) ?? 0,
    })),
  });
});

/* ----- POST /cover-art/folders ----- */

const CreateFolderBody = z.object({
  name: z.string().min(1).max(100),
});

router.post(
  "/cover-art/folders",
  validateBody(CreateFolderBody),
  async (req: Request, res: Response) => {
    const { name } = req.body as z.infer<typeof CreateFolderBody>;
    const [folder] = await db
      .insert(coverArtFolders)
      .values({ userId: req.userId!, name })
      .returning();
    res.status(201).json({
      id: folder!.id,
      name: folder!.name,
      createdAt: folder!.createdAt.toISOString(),
      count: 0,
    });
  },
);

/* ----- DELETE /cover-art/folders/:id ----- */

const FolderIdParams = z.object({ id: z.coerce.number().int().positive() });

router.delete(
  "/cover-art/folders/:id",
  validateParams(FolderIdParams),
  async (req: Request, res: Response) => {
    const { id } = req.params as unknown as z.infer<typeof FolderIdParams>;
    const result = await db
      .delete(coverArtFolders)
      .where(and(eq(coverArtFolders.id, id), eq(coverArtFolders.userId, req.userId!)));
    void result;
    res.status(204).end();
  },
);

/* ----- GET /cover-art/branches/:branchId/cover ----- */

const BranchIdParams = z.object({ branchId: z.coerce.number().int().positive() });

router.get(
  "/cover-art/branches/:branchId/cover",
  validateParams(BranchIdParams),
  async (req: Request, res: Response) => {
    const { branchId } = req.params as unknown as z.infer<typeof BranchIdParams>;
    if (!(await assertOwnsBranch(req.userId!, branchId))) {
      res.status(404).json({ error: "Branch not found." });
      return;
    }
    const [row] = await db
      .select()
      .from(branchCovers)
      .innerJoin(coverArtAssets, eq(branchCovers.assetId, coverArtAssets.id))
      .where(eq(branchCovers.branchId, branchId))
      .limit(1);
    if (!row) {
      res.json({ asset: null });
      return;
    }
    res.json({ asset: buildAssetView(row.cover_art_assets) });
  },
);

const AttachBody = z.object({ assetId: z.number().int().positive() });

router.put(
  "/cover-art/branches/:branchId/cover",
  validateParams(BranchIdParams),
  validateBody(AttachBody),
  async (req: Request, res: Response) => {
    const { branchId } = req.params as unknown as z.infer<typeof BranchIdParams>;
    const { assetId } = req.body as z.infer<typeof AttachBody>;
    if (!(await assertOwnsBranch(req.userId!, branchId))) {
      res.status(404).json({ error: "Branch not found." });
      return;
    }
    if (!(await assertOwnsAsset(req.userId!, assetId))) {
      res.status(404).json({ error: "Cover art not found." });
      return;
    }
    await db
      .insert(branchCovers)
      .values({ branchId, assetId })
      .onConflictDoUpdate({
        target: branchCovers.branchId,
        set: { assetId, attachedAt: new Date() },
      });
    res.status(204).end();
  },
);

router.delete(
  "/cover-art/branches/:branchId/cover",
  validateParams(BranchIdParams),
  async (req: Request, res: Response) => {
    const { branchId } = req.params as unknown as z.infer<typeof BranchIdParams>;
    if (!(await assertOwnsBranch(req.userId!, branchId))) {
      res.status(404).json({ error: "Branch not found." });
      return;
    }
    await db.delete(branchCovers).where(eq(branchCovers.branchId, branchId));
    res.status(204).end();
  },
);

export default router;
