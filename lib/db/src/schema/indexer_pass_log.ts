import { pgTable, bigserial, integer, timestamp, index } from "drizzle-orm/pg-core";

/**
 * Per-pass stats for the background tag-indexer worker.
 *
 * A row is written at the end of every completed indexer pass so that
 * operators can track trends in pass duration, stale-song load, and
 * skipped-tick frequency over time — surviving server restarts.
 *
 * Columns
 * -------
 * recorded_at       – wall-clock time when the pass finished
 * duration_ms       – how long the pass took (milliseconds)
 * stale_song_count  – number of stale songs found at the start of the pass
 * ticks_skipped     – number of scheduler ticks skipped while this pass was running
 *                     (per-pass delta; ticks fired after this pass started and
 *                      before it finished that found a pass already in flight)
 */
export const indexerPassLog = pgTable(
  "indexer_pass_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
    durationMs: integer("duration_ms").notNull(),
    staleSongCount: integer("stale_song_count").notNull(),
    ticksSkipped: integer("ticks_skipped").notNull().default(0),
  },
  (t) => [index("indexer_pass_log_recorded_at_idx").on(t.recordedAt)],
);

export type IndexerPassLog = typeof indexerPassLog.$inferSelect;
export type InsertIndexerPassLog = typeof indexerPassLog.$inferInsert;
