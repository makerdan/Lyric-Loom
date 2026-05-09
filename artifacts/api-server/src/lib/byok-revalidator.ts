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
import { clerkClient } from "@clerk/express";
import { decryptByokKey, validateByokKey, type ByokProvider } from "./byok-crypto";
import { sendByokKeyInvalidEmail, sendByokKeyRecoveredEmail } from "./email";
import { logger } from "./logger";

const REVALIDATION_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
const STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000; // recheck keys older than 24 h
const BOOT_DELAY_MS = 60_000; // 60 s after startup to let the DB settle

/**
 * Re-validates a single `byok_keys` row in-place.
 * Returns true on success, false on failure.
 *
 * `prevValidationError` is the row's `validation_error` value as observed by
 * the caller BEFORE this run. We use it to decide whether to send the
 * "your key stopped working" email — only fresh failures (transitions from
 * a healthy or never-validated state into a broken state) trigger an email.
 * Keys that were already broken stay silent so users aren't spammed every
 * 24 hours.
 */
export async function revalidateStoredKey(row: {
  id: number;
  provider: string;
  encryptedKey: string;
  userId: string;
  prevValidationError: string | null;
}): Promise<boolean> {
  const wasAlreadyBroken = !!row.prevValidationError && row.prevValidationError.length > 0;

  const markFailed = async (reason: string): Promise<void> => {
    await db
      .update(byokKeys)
      .set({
        validationError: reason,
        validatedAt: null,
        updatedAt: sql`now()`,
      })
      .where(sql`${byokKeys.id} = ${row.id}`);
    if (!wasAlreadyBroken) {
      await notifyUserOfInvalidKey(row.userId, row.provider, reason);
    }
  };

  let plaintext: string;
  try {
    plaintext = decryptByokKey(row.encryptedKey);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Decryption failed.";
    logger.warn(
      { err, userId: row.userId, provider: row.provider },
      "byok-revalidator: decrypt failed",
    );
    await markFailed(reason);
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
      { userId: row.userId, provider: row.provider, wasAlreadyBroken },
      "byok-revalidator: key still valid",
    );
    if (wasAlreadyBroken) {
      await notifyUserOfRecoveredKey(row.userId, row.provider);
    }
    return true;
  } else {
    const reason = result.reason ?? "Revalidation failed.";
    logger.warn(
      { userId: row.userId, provider: row.provider, reason },
      "byok-revalidator: key is no longer valid",
    );
    await markFailed(reason);
    return false;
  }
}

/**
 * Look up the user's primary email address via Clerk and send the
 * "key is working again" confirmation. All errors are swallowed and
 * logged — a transient Clerk or email outage must NEVER abort the
 * revalidation loop.
 */
async function notifyUserOfRecoveredKey(userId: string, provider: string): Promise<void> {
  try {
    const user = await clerkClient.users.getUser(userId);
    const email =
      user?.emailAddresses?.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress ??
      user?.emailAddresses?.[0]?.emailAddress;
    if (!email) {
      logger.warn(
        { userId, provider },
        "byok-revalidator: cannot notify user of recovery — no email address on file",
      );
      return;
    }
    const result = await sendByokKeyRecoveredEmail({ to: email, provider });
    logger.info(
      { userId, provider, emailOk: result.ok, skipped: result.skipped ?? false },
      "byok-revalidator: key-recovered notification dispatched",
    );
  } catch (err) {
    logger.warn(
      { err, userId, provider },
      "byok-revalidator: failed to notify user of key recovery",
    );
  }
}

/**
 * Look up the user's primary email address via Clerk and send the
 * "key stopped working" alert. All errors are swallowed and logged —
 * a transient Clerk or email outage must NEVER abort the revalidation
 * loop.
 */
async function notifyUserOfInvalidKey(
  userId: string,
  provider: string,
  reason: string,
): Promise<void> {
  try {
    const user = await clerkClient.users.getUser(userId);
    const email =
      user?.emailAddresses?.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress ??
      user?.emailAddresses?.[0]?.emailAddress;
    if (!email) {
      logger.warn(
        { userId, provider },
        "byok-revalidator: cannot notify user — no email address on file",
      );
      return;
    }
    const result = await sendByokKeyInvalidEmail({ to: email, provider, reason });
    logger.info(
      { userId, provider, emailOk: result.ok, skipped: result.skipped ?? false },
      "byok-revalidator: invalid-key notification dispatched",
    );
  } catch (err) {
    logger.warn(
      { err, userId, provider },
      "byok-revalidator: failed to notify user of invalid key",
    );
  }
}

/**
 * Single revalidation pass. Exported for test coverage of the scheduler's
 * stale-threshold filtering and column projection — the recurring timer
 * itself is just `setTimeout(runRevalidationOnce, INTERVAL)` and not worth
 * unit-testing in isolation.
 */
export async function runRevalidationOnce(): Promise<void> {
  return runRevalidation();
}

async function runRevalidation(): Promise<void> {
  const staleThreshold = new Date(Date.now() - STALE_THRESHOLD_MS);

  const rows = await db
    .select({
      id: byokKeys.id,
      userId: byokKeys.userId,
      provider: byokKeys.provider,
      encryptedKey: byokKeys.encryptedKey,
      // We need the prior validationError so revalidateStoredKey can decide
      // whether the row is transitioning from healthy → broken (the only
      // case in which we should email the user). Snapshotting it here in
      // the same query also avoids an extra round-trip per key.
      prevValidationError: byokKeys.validationError,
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
