import { Router } from "express";
import { z } from "zod";
import { validateBody } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";
import { logSearchClick } from "../search/telemetry";

const router = Router();
router.use(requireAuth);

const ClickBodySchema = z.object({
  searchEventId: z
    .string()
    .regex(/^\d+$/, "searchEventId must be a numeric string")
    .transform((v) => BigInt(v)),
  songId: z.number().int().positive(),
  action: z.enum(["open", "star", "branch", "export"]),
  position: z.number().int().min(0).nullable().optional(),
});

router.post("/search/click", validateBody(ClickBodySchema), async (req, res) => {
  const body = req.body as z.infer<typeof ClickBodySchema>;
  await logSearchClick({
    searchEventId: body.searchEventId,
    userId: req.userId!,
    songId: body.songId,
    action: body.action,
    position: body.position ?? null,
  });
  res.status(204).send();
});

export default router;
