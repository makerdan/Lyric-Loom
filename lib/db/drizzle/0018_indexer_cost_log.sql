-- Stage 5: Indexer Cost Log — tracks token usage and cost attribution for
-- every LLM tag-extraction call and every embedding API call made by the
-- background indexer.  `billed_to` distinguishes platform keys from BYOK.

CREATE TABLE IF NOT EXISTS indexer_cost_log (
  id            bigserial    PRIMARY KEY,
  song_id       integer      NOT NULL,
  call_type     text         NOT NULL
    CONSTRAINT indexer_cost_log_call_type_check
      CHECK (call_type IN ('tag_extraction', 'lyric_embedding', 'style_embedding')),
  provider      text         NOT NULL DEFAULT 'openai',
  model         text         NOT NULL,
  input_tokens  integer      NOT NULL DEFAULT 0,
  output_tokens integer      NOT NULL DEFAULT 0,
  billed_to     text         NOT NULL DEFAULT 'platform'
    CONSTRAINT indexer_cost_log_billed_to_check
      CHECK (billed_to IN ('platform', 'byok')),
  created_at    timestamptz  NOT NULL DEFAULT now()
);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS indexer_cost_log_song_id_idx
  ON indexer_cost_log (song_id);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS indexer_cost_log_created_at_idx
  ON indexer_cost_log (created_at);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS indexer_cost_log_call_type_idx
  ON indexer_cost_log (call_type);--> statement-breakpoint
