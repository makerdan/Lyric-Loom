import { pgTable, bigserial, integer, timestamp, index } from "drizzle-orm/pg-core";

/**
 * Per-pass stats for the injection-offender cleanup scheduler.
 *
 * A row is written at the end of every completed cleanup pass so that
 * operators can track deletion history across server restarts.
 *
 * Columns
 * -------
 * recorded_at   – wall-clock time when the pass finished
 * deleted_count – number of inert offender rows removed in this pass
 * duration_ms   – how long the pass took (milliseconds)
 */
export const offenderCleanupLog = pgTable(
  "offender_cleanup_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
    deletedCount: integer("deleted_count").notNull(),
    durationMs: integer("duration_ms").notNull(),
  },
  (t) => [index("offender_cleanup_log_recorded_at_idx").on(t.recordedAt)],
);

export type OffenderCleanupLog = typeof offenderCleanupLog.$inferSelect;
export type InsertOffenderCleanupLog = typeof offenderCleanupLog.$inferInsert;
