import { Router } from "express";
import { z } from "zod";
import { db } from "@workspace/db";
import { userSettings } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth } from "../middleware/requireAuth";
import { isAdminUser } from "../middleware/requireAdmin";
import { validateBody } from "../middleware/validate";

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
  // Suno
  sunoProfileUrl: z.string().max(500).nullable().optional(),
  defaultInstrumental: z.boolean().optional(),
  // Studio Session Behavior
  autoSave: z.boolean().optional(),
  showWordCount: z.boolean().optional(),
  lineNumbers: z.boolean().optional(),
  spellcheck: z.boolean().optional(),
  showExcludeStyles: z.boolean().optional(),
  // Accessibility
  reduceMotion: z.boolean().optional(),
  highContrast: z.boolean().optional(),
  dyslexiaFont: z.boolean().optional(),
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
    // Suno
    sunoProfileUrl: settings.sunoProfileUrl,
    defaultInstrumental: settings.defaultInstrumental,
    // Studio Session Behavior
    autoSave: settings.autoSave,
    showWordCount: settings.showWordCount,
    lineNumbers: settings.lineNumbers,
    spellcheck: settings.spellcheck,
    showExcludeStyles: settings.showExcludeStyles,
    // Accessibility
    reduceMotion: settings.reduceMotion,
    highContrast: settings.highContrast,
    dyslexiaFont: settings.dyslexiaFont,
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
    "sunoProfileUrl",
    "defaultInstrumental",
    "autoSave",
    "showWordCount",
    "lineNumbers",
    "spellcheck",
    "showExcludeStyles",
    "reduceMotion",
    "highContrast",
    "dyslexiaFont",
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

export default router;
