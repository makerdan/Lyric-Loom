import { pgTable, bigserial, integer, timestamp, index } from "drizzle-orm/pg-core";

/**
 * Per-pass stats for the injection-hits cleanup scheduler.
 *
 * A row is written at the end of every completed cleanup pass so that
 * operators can track deletion history across server restarts.
 *
 * Columns
 * -------
 * recorded_at   – wall-clock time when the pass finished
 * deleted_count – number of stale hit rows removed in this pass
 * duration_ms   – how long the pass took (milliseconds)
 */
export const hitsCleanupLog = pgTable(
  "hits_cleanup_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
    deletedCount: integer("deleted_count").notNull(),
    durationMs: integer("duration_ms").notNull(),
  },
  (t) => [index("hits_cleanup_log_recorded_at_idx").on(t.recordedAt)],
);

export type HitsCleanupLog = typeof hitsCleanupLog.$inferSelect;
export type InsertHitsCleanupLog = typeof hitsCleanupLog.$inferInsert;
