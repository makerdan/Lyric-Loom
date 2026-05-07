-- Down migration: Stage 5 Song Embeddings rollback
-- Drops HNSW indexes, embedding columns, and the vector extension guard.
-- Safe to run even if the columns / indexes do not exist (IF EXISTS guards).

DROP INDEX IF EXISTS saved_songs_style_embedding_hnsw_idx;
DROP INDEX IF EXISTS saved_songs_lyric_embedding_hnsw_idx;

ALTER TABLE saved_songs DROP COLUMN IF EXISTS indexed_style_hash;
ALTER TABLE saved_songs DROP COLUMN IF EXISTS indexed_lyric_hash;
ALTER TABLE saved_songs DROP COLUMN IF EXISTS embedding_version;
ALTER TABLE saved_songs DROP COLUMN IF EXISTS embedding_model;
ALTER TABLE saved_songs DROP COLUMN IF EXISTS style_embedding;
ALTER TABLE saved_songs DROP COLUMN IF EXISTS lyric_embedding;
