import { Router } from "express";
import { z } from "zod";
import { db } from "@workspace/db";
import { userSettings } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth } from "../middleware/requireAuth";
import { isAdminUser } from "../middleware/requireAdmin";
import { validateBody } from "../middleware/validate";

const UpdateSettingsBodySchema = z.object({
  displayName: z.string().nullable().optional(),
  emailNotifications: z.boolean().optional(),
  // Appearance
  fontSize: z.enum(["small", "medium", "large", "x-large"]).optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
  colorAccent: z.enum(["blue", "purple", "green", "rose", "orange"]).optional(),
  compactMode: z.boolean().optional(),
  // AI & Writing
  defaultTone: z.enum(["poetic", "playful", "serious", "neutral"]).optional(),
  defaultGenre: z.enum(["hip-hop", "pop", "r&b", "country", "rock", "jazz", "other"]).optional(),
  responseLength: z.enum(["short", "medium", "detailed"]).optional(),
  language: z.string().max(100).optional(),
  // Studio Session Behavior
  autoSave: z.boolean().optional(),
  showWordCount: z.boolean().optional(),
  lineNumbers: z.boolean().optional(),
  spellcheck: z.boolean().optional(),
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
    // Appearance
    fontSize: settings.fontSize,
    theme: settings.theme,
    colorAccent: settings.colorAccent,
    compactMode: settings.compactMode,
    // AI & Writing
    defaultTone: settings.defaultTone,
    defaultGenre: settings.defaultGenre,
    responseLength: settings.responseLength,
    language: settings.language,
    // Studio Session Behavior
    autoSave: settings.autoSave,
    showWordCount: settings.showWordCount,
    lineNumbers: settings.lineNumbers,
    spellcheck: settings.spellcheck,
    // Accessibility
    reduceMotion: settings.reduceMotion,
    highContrast: settings.highContrast,
    dyslexiaFont: settings.dyslexiaFont,
  };
}

router.get("/settings", async (req, res) => {
  let [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, req.userId));

  if (!settings) {
    [settings] = await db.insert(userSettings).values({ userId: req.userId }).returning();
  }

  res.json(formatSettings(settings!));
});

router.patch("/settings", validateBody(UpdateSettingsBodySchema), async (req, res) => {
  const body = req.body as z.infer<typeof UpdateSettingsBodySchema>;

  const updateData: Record<string, unknown> = {
    updatedAt: new Date(),
  };

  const fields = [
    "displayName",
    "emailNotifications",
    "fontSize",
    "theme",
    "colorAccent",
    "compactMode",
    "defaultTone",
    "defaultGenre",
    "responseLength",
    "language",
    "autoSave",
    "showWordCount",
    "lineNumbers",
    "spellcheck",
    "reduceMotion",
    "highContrast",
    "dyslexiaFont",
  ] as const;

  for (const field of fields) {
    if (body[field] !== undefined) {
      updateData[field] = body[field];
    }
  }

  let [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, req.userId));

  if (!settings) {
    [settings] = await db
      .insert(userSettings)
      .values({ userId: req.userId, ...updateData })
      .returning();
  } else {
    [settings] = await db
      .update(userSettings)
      .set(updateData)
      .where(eq(userSettings.userId, req.userId))
      .returning();
  }

  res.json(formatSettings(settings!));
});

export default router;
