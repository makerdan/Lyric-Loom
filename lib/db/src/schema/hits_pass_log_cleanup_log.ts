import { pgTable, bigserial, integer, timestamp, index } from "drizzle-orm/pg-core";

/**
 * Per-pass stats for the hits-pass-log cleanup scheduler.
 *
 * A row is written at the end of every completed cleanup pass so that
 * operators can track deletion history across server restarts.
 *
 * Columns
 * -------
 * recorded_at   – wall-clock time when the pass finished
 * deleted_count – number of stale hits_cleanup_log rows removed in this pass
 * duration_ms   – how long the pass took (milliseconds)
 */
export const hitsPassLogCleanupLog = pgTable(
  "hits_pass_log_cleanup_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
    deletedCount: integer("deleted_count").notNull(),
    durationMs: integer("duration_ms").notNull(),
  },
  (t) => [index("hits_pass_log_cleanup_log_recorded_at_idx").on(t.recordedAt)],
);

export type HitsPassLogCleanupLog = typeof hitsPassLogCleanupLog.$inferSelect;
export type InsertHitsPassLogCleanupLog = typeof hitsPassLogCleanupLog.$inferInsert;
