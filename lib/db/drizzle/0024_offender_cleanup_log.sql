-- Persist per-pass offender cleanup stats so admins can track row-deletion
-- history across server restarts (mirrors the indexer_pass_log pattern).

CREATE TABLE IF NOT EXISTS offender_cleanup_log (
  id            bigserial    PRIMARY KEY,
  recorded_at   timestamptz  NOT NULL DEFAULT now(),
  deleted_count integer      NOT NULL,
  duration_ms   integer      NOT NULL
);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS offender_cleanup_log_recorded_at_idx
  ON offender_cleanup_log (recorded_at);--> statement-breakpoint
