/**
 * GET /api/search/status
 *
 * Public endpoint — no authentication required.
 * Mounted BEFORE any router that calls router.use(requireAuth) so that it is
 * reachable without a session cookie.
 *
 * Returns whether semantic (embedding-based) search is currently available.
 * The frontend polls this endpoint (every ~60 s) to surface a non-blocking
 * informational banner when the server has fallen back to tag-only search.
 *
 * semanticSearchAvailable is false when:
 *   - The embedding API returned a permanent "not supported" error, OR
 *   - The pgvector extension / lyric_embedding column is not in the DB schema.
 */

import { Router } from "express";
import { isSemanticSearchAvailable } from "../indexer";

const router = Router();

router.get("/search/status", async (_req, res) => {
  const semanticSearchAvailable = await isSemanticSearchAvailable();
  res.json({ semanticSearchAvailable });
});

export default router;
