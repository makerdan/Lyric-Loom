-- Stage 5: Song Embeddings — lyric and style vector columns + HNSW indexes
-- Requires pgvector extension (confirmed available in Stage 0, pgvector 0.8.0).
-- Gated on CREATE EXTENSION vector succeeding; Stages 1–4 remain operational
-- if pgvector is unavailable.

-- 0. Ensure the extension is present
CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint

-- 1. Embedding content columns
ALTER TABLE "saved_songs" ADD COLUMN IF NOT EXISTS "lyric_embedding"   vector(1536);--> statement-breakpoint
ALTER TABLE "saved_songs" ADD COLUMN IF NOT EXISTS "style_embedding"   vector(1536);--> statement-breakpoint

-- 2. Embedding metadata columns
ALTER TABLE "saved_songs" ADD COLUMN IF NOT EXISTS "embedding_model"   text;--> statement-breakpoint
ALTER TABLE "saved_songs" ADD COLUMN IF NOT EXISTS "embedding_version" smallint;--> statement-breakpoint
ALTER TABLE "saved_songs" ADD COLUMN IF NOT EXISTS "indexed_lyric_hash" text;--> statement-breakpoint
ALTER TABLE "saved_songs" ADD COLUMN IF NOT EXISTS "indexed_style_hash" text;--> statement-breakpoint

-- 3. HNSW indexes for approximate nearest-neighbor search
--    m=16 and ef_construction=64 match the task specification.
--    vector_cosine_ops chosen because normalised text embeddings from
--    text-embedding-3-small are unit vectors; cosine distance == angular distance.
CREATE INDEX IF NOT EXISTS saved_songs_lyric_embedding_hnsw_idx
  ON saved_songs
  USING hnsw (lyric_embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS saved_songs_style_embedding_hnsw_idx
  ON saved_songs
  USING hnsw (style_embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);--> statement-breakpoint
