/**
 * Background BYOK key revalidation scheduler.
 *
 * Runs every 24 hours and re-tests every stored BYOK key that has not been
 * checked within the last 24 hours. Failed revalidations write the error
 * reason to `byok_keys.validation_error` and clear `validated_at` so the
 * resolver and UI both treat the key as broken. Successful revalidations
 * refresh `validated_at` and clear any prior error.
 *
 * The job is fire-and-forget: failures are logged but never crash the server.
 */

import { db, byokKeys } from "@workspace/db";
import { sql, lt, or, isNull } from "drizzle-orm";
import { decryptByokKey, validateByokKey, type ByokProvider } from "./byok-crypto";
import { logger } from "./logger";

const REVALIDATION_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
const STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000; // recheck keys older than 24 h
const BOOT_DELAY_MS = 60_000; // 60 s after startup to let the DB settle

/**
 * Re-validates a single `byok_keys` row in-place.
 * Returns true on success, false on failure.
 */
export async function revalidateStoredKey(row: {
  id: number;
  provider: string;
  encryptedKey: string;
  userId: string;
}): Promise<boolean> {
  let plaintext: string;
  try {
    plaintext = decryptByokKey(row.encryptedKey);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Decryption failed.";
    logger.warn(
      { err, userId: row.userId, provider: row.provider },
      "byok-revalidator: decrypt failed",
    );
    await db
      .update(byokKeys)
      .set({
        validationError: reason,
        validatedAt: null,
        updatedAt: sql`now()`,
      })
      .where(sql`${byokKeys.id} = ${row.id}`);
    return false;
  }

  const result = await validateByokKey(row.provider as ByokProvider, plaintext);

  if (result.ok) {
    await db
      .update(byokKeys)
      .set({
        validatedAt: sql`now()`,
        validationError: null,
        modelsAvailable: result.models ? JSON.stringify(result.models) : null,
        updatedAt: sql`now()`,
      })
      .where(sql`${byokKeys.id} = ${row.id}`);
    logger.info(
      { userId: row.userId, provider: row.provider },
      "byok-revalidator: key still valid",
    );
    return true;
  } else {
    await db
      .update(byokKeys)
      .set({
        validationError: result.reason ?? "Revalidation failed.",
        validatedAt: null,
        updatedAt: sql`now()`,
      })
      .where(sql`${byokKeys.id} = ${row.id}`);
    logger.warn(
      { userId: row.userId, provider: row.provider, reason: result.reason },
      "byok-revalidator: key is no longer valid",
    );
    return false;
  }
}

async function runRevalidation(): Promise<void> {
  const staleThreshold = new Date(Date.now() - STALE_THRESHOLD_MS);

  const rows = await db
    .select({
      id: byokKeys.id,
      userId: byokKeys.userId,
      provider: byokKeys.provider,
      encryptedKey: byokKeys.encryptedKey,
    })
    .from(byokKeys)
    .where(or(isNull(byokKeys.validatedAt), lt(byokKeys.validatedAt, staleThreshold)));

  if (rows.length === 0) {
    logger.info("byok-revalidator: no stale keys to recheck");
    return;
  }

  logger.info({ count: rows.length }, "byok-revalidator: starting batch revalidation");

  let passed = 0;
  let failed = 0;

  // Stagger requests to avoid hammering providers simultaneously.
  for (const row of rows) {
    const ok = await revalidateStoredKey(row);
    if (ok) passed++;
    else failed++;
    // Small delay between providers to be a polite API citizen.
    await new Promise((res) => setTimeout(res, 500));
  }

  logger.info(
    { passed, failed, total: rows.length },
    `byok-revalidator: batch complete — ${passed} valid, ${failed} invalid`,
  );
}

function scheduleRevalidation(delayMs: number): void {
  setTimeout(() => {
    runRevalidation()
      .catch((err: unknown) => {
        logger.error({ err }, "byok-revalidator: unexpected crash");
      })
      .finally(() => {
        scheduleRevalidation(REVALIDATION_INTERVAL_MS);
      });
  }, delayMs);
}

/**
 * Call once after the server starts listening.
 * Runs a first pass 60 seconds after boot, then repeats every 24 hours.
 */
export function startByokRevalidationScheduler(): void {
  logger.info({ nextRunIn: "60s", interval: "24h" }, "byok-revalidator: scheduler registered");
  scheduleRevalidation(BOOT_DELAY_MS);
}
