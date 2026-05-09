/**
 * GET /api/indexer/status
 *
 * Lightweight progress endpoint for the background tag/embedding indexer.
 * The frontend polls this every few seconds while there are stale songs
 * so users can see their library being analysed.
 */

import { Router, type IRouter } from "express";
import { GetIndexerStatusResponse } from "@workspace/api-zod";
import { countStaleSongs, countTotalSongs } from "../indexer/index";
import { isIndexerPassRunning } from "../indexer/worker";
import { requireAuth } from "../middleware/requireAuth";
import { logger } from "../lib/logger";

const router: IRouter = Router();

router.use(requireAuth);

router.get("/indexer/status", async (_req, res) => {
  try {
    const [stale, total] = await Promise.all([countStaleSongs(), countTotalSongs()]);
    const body = GetIndexerStatusResponse.parse({
      stale,
      total,
      running: isIndexerPassRunning(),
    });
    res.json(body);
  } catch (err) {
    logger.error({ err }, "indexer-status: failed to compute status");
    // Degrade gracefully — the indicator is non-essential UX. Returning
    // zeros + running=false lets the client hide the indicator instead
    // of surfacing a scary error toast for a background-info endpoint.
    res.json({ stale: 0, total: 0, running: false });
  }
});

export default router;
