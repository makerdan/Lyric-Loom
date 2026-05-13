import { Router } from "express";
import { z } from "zod";
import { db } from "@workspace/db";
import { userSettings, byokKeys, subscriptions } from "@workspace/db";
import { eq } from "drizzle-orm";
import { MODEL_CATALOG, TIER_CONFIG, type Tier, type ModelEntry } from "@workspace/shared-config";
import { requireAuth } from "../middleware/requireAuth";
import { isAdminUser } from "../middleware/requireAdmin";
import { validateBody } from "../middleware/validate";
import { SUPPORTED_BYOK_PROVIDERS, validateByokKey, type ByokProvider } from "../lib/byok-crypto";
import { serverHasCredentialsFor } from "../lib/byok-resolver";

const THEMES = [
  "light",
  "dark",
  "system",
  "midnight",
  "sunset",
  "forest",
  "ocean",
  "arctic",
  "rose-gold",
  "neon",
  "solarized",
  "mocha",
  "ash",
] as const;

const ACCENTS = [
  "blue",
  "purple",
  "green",
  "rose",
  "orange",
  "red",
  "yellow",
  "teal",
  "indigo",
  "pink",
  "amber",
  "cyan",
  "lime",
  "violet",
  "slate",
  "custom",
] as const;

const UpdateSettingsBodySchema = z.object({
  displayName: z.string().nullable().optional(),
  emailNotifications: z.boolean().optional(),
  // Profile
  profileImage: z.string().nullable().optional(),
  // Appearance
  fontSize: z.enum(["small", "medium", "large", "x-large"]).optional(),
  theme: z.enum(THEMES).optional(),
  colorAccent: z.enum(ACCENTS).optional(),
  customAccentHex: z.string().max(20).nullable().optional(),
  compactMode: z.boolean().optional(),
  // AI & Writing
  defaultTone: z.array(z.string().max(100)).min(1).optional(),
  defaultGenre: z.array(z.string().max(100)).min(1).optional(),
  defaultModel: z.string().max(100).nullable().optional(),
  responseLength: z.enum(["short", "medium", "detailed"]).optional(),
  language: z.string().max(200).optional(),
  emojiInLyrics: z
    .enum(["off", "title-only", "headers-only", "title-and-headers", "anywhere"])
    .optional(),
  genreWeighting: z.boolean().optional(),
  filterCliches: z.boolean().optional(),
  quickAnswer: z.boolean().optional(),
  // Suno
  sunoProfileUrl: z.string().max(500).nullable().optional(),
  defaultInstrumental: z.boolean().optional(),
  // Studio Session Behavior
  autoSave: z.boolean().optional(),
  showWordCount: z.boolean().optional(),
  lineNumbers: z.boolean().optional(),
  spellcheck: z.boolean().optional(),
  showExcludeStyles: z.boolean().optional(),
  lineageViewMode: z.enum(["snapshot", "hierarchy"]).optional(),
  // Accessibility
  reduceMotion: z.boolean().optional(),
  highContrast: z.boolean().optional(),
  dyslexiaFont: z.boolean().optional(),
  // Keyboard Shortcuts
  shortcutOverrides: z.string().max(10000).nullable().optional(),
});

const router = Router();

router.use(requireAuth);

function formatSettings(settings: NonNullable<typeof userSettings.$inferSelect>) {
  return {
    userId: settings.userId,
    displayName: settings.displayName,
    emailNotifications: settings.emailNotifications,
    isAdmin: isAdminUser(settings.userId),
    updatedAt: settings.updatedAt.toISOString(),
    // Profile
    profileImage: settings.profileImage,
    // Appearance
    fontSize: settings.fontSize,
    theme: settings.theme,
    colorAccent: settings.colorAccent,
    customAccentHex: settings.customAccentHex,
    compactMode: settings.compactMode,
    // AI & Writing — stored as comma-separated text, exposed as arrays
    defaultTone: settings.defaultTone
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean),
    defaultGenre: settings.defaultGenre
      .split(",")
      .map((g) => g.trim())
      .filter(Boolean),
    defaultModel: settings.defaultModel,
    responseLength: settings.responseLength,
    language: settings.language,
    emojiInLyrics: settings.emojiInLyrics,
    genreWeighting: settings.genreWeighting,
    filterCliches: settings.filterCliches,
    quickAnswer: settings.quickAnswer,
    // Suno
    sunoProfileUrl: settings.sunoProfileUrl,
    defaultInstrumental: settings.defaultInstrumental,
    // Studio Session Behavior
    autoSave: settings.autoSave,
    showWordCount: settings.showWordCount,
    lineNumbers: settings.lineNumbers,
    spellcheck: settings.spellcheck,
    showExcludeStyles: settings.showExcludeStyles,
    lineageViewMode: settings.lineageViewMode,
    // Accessibility
    reduceMotion: settings.reduceMotion,
    highContrast: settings.highContrast,
    dyslexiaFont: settings.dyslexiaFont,
    // Keyboard Shortcuts
    shortcutOverrides: settings.shortcutOverrides,
  };
}

router.get("/settings", async (req, res) => {
  // Atomic upsert: insert defaults on first access, no-op update if row already
  // exists.  Eliminates the select-then-maybe-insert race condition where two
  // simultaneous first-time requests could both observe no row and both attempt
  // an INSERT, causing a unique-constraint violation on userId.
  const [settings] = await db
    .insert(userSettings)
    .values({ userId: req.userId })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { updatedAt: userSettings.updatedAt }, // keep existing value — no-op
    })
    .returning();

  res.json(formatSettings(settings!));
});

router.patch("/settings", validateBody(UpdateSettingsBodySchema), async (req, res) => {
  const body = req.body as z.infer<typeof UpdateSettingsBodySchema>;

  const updateData: Partial<typeof userSettings.$inferInsert> & { updatedAt: Date } = {
    updatedAt: new Date(),
  };

  const fields = [
    "displayName",
    "emailNotifications",
    "profileImage",
    "fontSize",
    "theme",
    "colorAccent",
    "customAccentHex",
    "compactMode",
    "defaultModel",
    "responseLength",
    "language",
    "emojiInLyrics",
    "genreWeighting",
    "filterCliches",
    "quickAnswer",
    "sunoProfileUrl",
    "defaultInstrumental",
    "autoSave",
    "showWordCount",
    "lineNumbers",
    "spellcheck",
    "showExcludeStyles",
    "lineageViewMode",
    "reduceMotion",
    "highContrast",
    "dyslexiaFont",
    "shortcutOverrides",
  ] as const;

  for (const field of fields) {
    if (body[field] !== undefined) {
      (updateData as Record<string, unknown>)[field] = body[field];
    }
  }

  // Serialize arrays to comma-separated text for storage
  if (body.defaultTone !== undefined) {
    updateData.defaultTone = body.defaultTone.join(",");
  }
  if (body.defaultGenre !== undefined) {
    updateData.defaultGenre = body.defaultGenre.join(",");
  }

  // Atomic upsert: insert a new row with the requested changes if the user has
  // no settings yet, or update the existing row — all in a single round-trip.
  // This eliminates the select-then-insert-or-update race where two concurrent
  // PATCH requests on a brand-new account could both observe no row and both
  // attempt an INSERT, causing a unique-constraint violation.
  const [settings] = await db
    .insert(userSettings)
    .values({ userId: req.userId, ...updateData })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: updateData,
    })
    .returning();

  res.json(formatSettings(settings!));
});

/* ------------------------------------------------------------------ */
/* Bookmarked style terms                                              */
/* ------------------------------------------------------------------ */

/**
 * GET /settings/bookmarks — returns the user's saved bookmark array.
 * The array is stored as a JSON blob in user_settings.bookmarked_styles.
 * Returns an empty array when no row or no data exists yet.
 */
router.get("/settings/bookmarks", async (req, res) => {
  const [row] = await db
    .select({ bookmarkedStyles: userSettings.bookmarkedStyles })
    .from(userSettings)
    .where(eq(userSettings.userId, req.userId))
    .limit(1);

  let bookmarks: unknown[] = [];
  if (row?.bookmarkedStyles) {
    try {
      const parsed: unknown = JSON.parse(row.bookmarkedStyles);
      if (Array.isArray(parsed)) bookmarks = parsed;
    } catch {
      // Corrupted data — return empty rather than erroring.
    }
  }

  res.json({ bookmarks });
});

const PutBookmarksSchema = z.object({
  bookmarks: z.array(z.record(z.string(), z.unknown())).max(500),
});

/**
 * PUT /settings/bookmarks — replaces the user's bookmark array atomically.
 * Accepts up to 500 bookmark objects. Uses an upsert so the endpoint works
 * even before the user's settings row has been created.
 */
router.put("/settings/bookmarks", validateBody(PutBookmarksSchema), async (req, res) => {
  const { bookmarks } = req.body as z.infer<typeof PutBookmarksSchema>;
  const serialized = JSON.stringify(bookmarks);

  await db
    .insert(userSettings)
    .values({ userId: req.userId, bookmarkedStyles: serialized })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { bookmarkedStyles: serialized, updatedAt: new Date() },
    });

  res.json({ bookmarks });
});

/* ------------------------------------------------------------------ */
/* BYOK helpers (Task #355)                                            */
/* ------------------------------------------------------------------ */

/**
 * POST /settings/byok/validate — dry-run a key against the provider WITHOUT
 * persisting it. Lets the UI tell the user "key looks valid — click Save"
 * before they commit, separating the validation step from the encrypt-and-
 * store step in `/billing/byok`.
 */
const ValidateByokSchema = z.object({
  provider: z.enum(SUPPORTED_BYOK_PROVIDERS),
  apiKey: z.string().min(8).max(500),
});

router.post("/settings/byok/validate", validateBody(ValidateByokSchema), async (req, res) => {
  const { provider, apiKey } = req.body as z.infer<typeof ValidateByokSchema>;
  const result = await validateByokKey(provider as ByokProvider, apiKey.trim());
  if (!result.ok) {
    res.status(400).json({
      ok: false,
      provider,
      reason: result.reason ?? "Validation failed.",
    });
    return;
  }
  res.json({
    ok: true,
    provider,
    models: result.models ?? [],
  });
});

/**
 * GET /settings/available-models — single source of truth for what the
 * model picker should display. Returns every model in the shared catalog
 * with derived `available`, `source`, `requiresBYOK`, and `provider`
 * fields so the picker can render badges + disabled states without
 * additional client-side logic.
 */
router.get("/settings/available-models", async (req, res) => {
  // Effective tier (default 'free' for users with no row yet).
  const [sub] = await db
    .select({ tier: subscriptions.tier })
    .from(subscriptions)
    .where(eq(subscriptions.userId, req.userId))
    .limit(1);
  const tier = (sub?.tier ?? "free") as Tier;
  const isAdmin = isAdminUser(req.userId);
  const tierCfg = TIER_CONFIG[tier];
  const tierAllows = (modelId: string) =>
    isAdmin || tierCfg.allowedModels === "all" || tierCfg.allowedModels.includes(modelId);

  // User's validated BYOK provider set.
  const userKeys = await db
    .select({ provider: byokKeys.provider, validatedAt: byokKeys.validatedAt })
    .from(byokKeys)
    .where(eq(byokKeys.userId, req.userId));
  const validatedProviders = new Set(
    userKeys.filter((k) => k.validatedAt !== null).map((k) => k.provider),
  );

  function decorate(entry: ModelEntry) {
    const hasUserKey = validatedProviders.has(entry.provider);
    const requiresBYOK = entry.requiresBYOK === true;
    const allowedByPlan = tierAllows(entry.id);
    const serverCanServe = !requiresBYOK && serverHasCredentialsFor(entry.provider);
    // A model is "available" when:
    //   - the tier permits it AND
    //   - the user has a validated BYOK key for the provider, OR the server
    //     has its own credentials for that provider (and the model is not
    //     BYOK-only).
    const available = isAdmin || (allowedByPlan && (hasUserKey || serverCanServe));
    const source: "byok" | "server" | "locked" = !available
      ? "locked"
      : hasUserKey
        ? "byok"
        : "server";
    const lockedReason: "plan" | "byok" | null = !allowedByPlan
      ? "plan"
      : !available
        ? "byok"
        : null;
    return {
      id: entry.id,
      provider: entry.provider,
      displayName: entry.displayName,
      vision: entry.vision === true,
      requiresBYOK,
      available,
      source,
      lockedReason,
    };
  }

  res.json({
    tier,
    models: MODEL_CATALOG.map(decorate),
  });
});

export default router;
