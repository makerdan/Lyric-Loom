import { pgTable, text, bigint, index } from "drizzle-orm/pg-core";

/**
 * Per-hit timestamp log for injection-offender detection.
 *
 * Each row represents one injection hit from a caller key (userId or IP).
 * The sanitizeBody middleware counts rows within the sliding window
 * (hit_time_ms > now - WINDOW_MS) to decide whether to flag a repeat offender.
 *
 * Storing hits in PostgreSQL (instead of a per-process Map) means every
 * worker in a Node.js cluster or PM2 multi-process deployment shares the
 * same running total — a caller cannot bypass the threshold by spreading
 * requests across workers.
 *
 * Expired rows (hit_time_ms <= now - WINDOW_MS) are pruned by the
 * middleware on each hit for the same key, keeping the index compact.
 */
export const injectionHits = pgTable(
  "injection_hits",
  {
    key: text("key").notNull(),
    hitTimeMs: bigint("hit_time_ms", { mode: "number" }).notNull(),
  },
  (t) => [index("injection_hits_key_time_idx").on(t.key, t.hitTimeMs)],
);

/**
 * Delay-window state for confirmed repeat offenders.
 *
 * Once a key crosses HIT_THRESHOLD hits within WINDOW_MS the middleware
 * writes a delayed_until_ms timestamp here.  Subsequent requests from
 * that key check this table first and are slowed down until the entry
 * expires.
 */
export const injectionOffenders = pgTable("injection_offenders", {
  key: text("key").primaryKey(),
  delayedUntilMs: bigint("delayed_until_ms", { mode: "number" }).notNull().default(0),
});

export type InjectionHit = typeof injectionHits.$inferSelect;
export type InjectionOffender = typeof injectionOffenders.$inferSelect;
