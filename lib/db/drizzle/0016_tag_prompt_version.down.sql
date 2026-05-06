-- Down migration: Stage 4 Tag Prompt Version rollback
-- Drops the tag_prompt_version column added by 0016_tag_prompt_version.sql

ALTER TABLE saved_songs DROP COLUMN IF EXISTS tag_prompt_version;
