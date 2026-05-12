/**
 * GET  /api/admin/cost-alert-settings
 * PUT  /api/admin/cost-alert-settings
 *
 * Allows admins to read and update the spend-spike alert configuration:
 *   - multiplier  : today's spend must exceed (baseline_avg × multiplier) to
 *                   trigger an alert. Defaults to SPEND_SPIKE_MULTIPLIER env
 *                   var, falling back to 3.
 *   - recipient   : email address to notify. Defaults to
 *                   SPEND_SPIKE_ALERT_RECIPIENT env var (may be empty).
 *
 * Values are persisted in the `admin_config` DB table so they survive
 * restarts without a redeploy. DB values take precedence over env vars.
 *
 * Protected by requireAdmin.
 *
 * PUT body: { multiplier: number, recipient: string }
 * Response: { multiplier: number, recipient: string, source: "db" | "env" }
 */

import { Router } from "express";
import { requireAdmin } from "../middleware/requireAdmin";
import { getSpikeSettings, updateSpikeSettings } from "../lib/spend-spike-alerter";
import { logger } from "../lib/logger";
import { pool } from "@workspace/db";
import { CONFIG_KEY_MULTIPLIER, CONFIG_KEY_RECIPIENT } from "../lib/spend-spike-alerter";

const router = Router();

async function hasDbOverride(): Promise<boolean> {
  const res = await pool.query<{ key: string }>(
    "SELECT key FROM admin_config WHERE key = ANY($1) LIMIT 1",
    [[CONFIG_KEY_MULTIPLIER, CONFIG_KEY_RECIPIENT]],
  );
  return res.rows.length > 0;
}

router.get("/admin/cost-alert-settings", requireAdmin, async (_req, res) => {
  try {
    const [settings, dbOverride] = await Promise.all([
      getSpikeSettings(),
      hasDbOverride().catch(() => false),
    ]);
    res.json({
      multiplier: settings.multiplier,
      recipient: settings.recipient,
      source: dbOverride ? "db" : "env",
    });
  } catch (err) {
    logger.error({ err }, "admin/cost-alert-settings GET: failed");
    res.status(500).json({ error: "Failed to load cost alert settings" });
  }
});

router.put("/admin/cost-alert-settings", requireAdmin, async (req, res) => {
  const { multiplier, recipient } = req.body as { multiplier: unknown; recipient: unknown };

  const parsedMultiplier =
    typeof multiplier === "number" ? multiplier : parseFloat(String(multiplier));
  if (!Number.isFinite(parsedMultiplier) || parsedMultiplier <= 0) {
    res.status(400).json({ error: "multiplier must be a positive number" });
    return;
  }
  if (typeof recipient !== "string") {
    res.status(400).json({ error: "recipient must be a string" });
    return;
  }

  try {
    const updated = await updateSpikeSettings(parsedMultiplier, recipient);
    res.json({ multiplier: updated.multiplier, recipient: updated.recipient, source: "db" });
  } catch (err) {
    logger.error({ err }, "admin/cost-alert-settings PUT: failed");
    res.status(500).json({ error: "Failed to save cost alert settings" });
  }
});

export default router;
