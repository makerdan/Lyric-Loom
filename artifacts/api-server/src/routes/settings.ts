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
});

const router = Router();

router.use(requireAuth);

router.get("/settings", async (req, res) => {
  let [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, req.userId));

  if (!settings) {
    [settings] = await db.insert(userSettings).values({ userId: req.userId }).returning();
  }

  res.json({
    userId: settings!.userId,
    displayName: settings!.displayName,
    emailNotifications: settings!.emailNotifications,
    isAdmin: isAdminUser(settings!.userId),
    updatedAt: settings!.updatedAt.toISOString(),
  });
});

router.patch("/settings", validateBody(UpdateSettingsBodySchema), async (req, res) => {
  const { displayName, emailNotifications } = req.body as z.infer<typeof UpdateSettingsBodySchema>;

  const updateData: Partial<{
    displayName: string | null;
    emailNotifications: boolean;
    updatedAt: Date;
  }> = {
    updatedAt: new Date(),
  };

  if (displayName !== undefined) {
    updateData.displayName = displayName;
  }
  if (emailNotifications !== undefined) {
    updateData.emailNotifications = emailNotifications;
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

  res.json({
    userId: settings!.userId,
    displayName: settings!.displayName,
    emailNotifications: settings!.emailNotifications,
    isAdmin: isAdminUser(settings!.userId),
    updatedAt: settings!.updatedAt.toISOString(),
  });
});

export default router;
