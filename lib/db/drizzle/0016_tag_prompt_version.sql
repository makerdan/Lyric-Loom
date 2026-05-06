-- Stage 4: Tag Prompt Version — ingestion pipeline tracking column
-- Tracks which version of the LLM tag-extraction prompt last indexed each song.
-- A value of 0 means the song has never been indexed by the LLM pipeline
-- (default), allowing a bump to TAG_EXTRACTION_PROMPT_VERSION to re-index
-- all songs whose prompt is stale.

ALTER TABLE "saved_songs"
  ADD COLUMN IF NOT EXISTS "tag_prompt_version" smallint NOT NULL DEFAULT 0;--> statement-breakpoint
