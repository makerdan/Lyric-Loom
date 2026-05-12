-- Persist per-pass indexer stats so admins can track trends in pass duration,
-- stale-song load, and skipped-tick frequency across server restarts.

CREATE TABLE IF NOT EXISTS indexer_pass_log (
  id                bigserial    PRIMARY KEY,
  recorded_at       timestamptz  NOT NULL DEFAULT now(),
  duration_ms       integer      NOT NULL,
  stale_song_count  integer      NOT NULL,
  ticks_skipped     integer      NOT NULL DEFAULT 0  -- per-pass delta, not cumulative
);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS indexer_pass_log_recorded_at_idx
  ON indexer_pass_log (recorded_at);--> statement-breakpoint
