-- Down migration: Stage 2 Search columns rollback
-- Drops all objects added by 0014_search_columns.sql

DROP INDEX IF EXISTS idx_songs_stale;
DROP INDEX IF EXISTS idx_songs_search_tags;
DROP INDEX IF EXISTS idx_songs_user_unfinished;
DROP INDEX IF EXISTS idx_songs_user_folder;
DROP INDEX IF EXISTS idx_songs_user_starred;
DROP INDEX IF EXISTS idx_songs_user_updated;
DROP INDEX IF EXISTS idx_songs_fts;

DROP TRIGGER IF EXISTS songs_fts_trigger ON saved_songs;
DROP FUNCTION IF EXISTS songs_fts_update();

ALTER TABLE saved_songs DROP COLUMN IF EXISTS indexer_version;
ALTER TABLE saved_songs DROP COLUMN IF EXISTS last_indexed_at;
ALTER TABLE saved_songs DROP COLUMN IF EXISTS search_tags;
ALTER TABLE saved_songs DROP COLUMN IF EXISTS fts_vector;
