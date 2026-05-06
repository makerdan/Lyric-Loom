-- Stage 2: Search columns (non-vector) for saved_songs
-- Adds fts_vector, search_tags, last_indexed_at, indexer_version
-- plus a trigger to keep fts_vector current and seven partial indexes.

-- 1. New columns
ALTER TABLE "saved_songs" ADD COLUMN "fts_vector" tsvector;--> statement-breakpoint
ALTER TABLE "saved_songs" ADD COLUMN "search_tags" text[];--> statement-breakpoint
ALTER TABLE "saved_songs" ADD COLUMN "last_indexed_at" timestamptz;--> statement-breakpoint
ALTER TABLE "saved_songs" ADD COLUMN "indexer_version" smallint;--> statement-breakpoint

-- 2. Trigger function
--    'simple' dictionary for title/keywords (no stemming, exact tokens)
--    'english' dictionary for prose fields (stemmed)
CREATE OR REPLACE FUNCTION songs_fts_update() RETURNS trigger AS $$
BEGIN
  NEW.fts_vector :=
    setweight(to_tsvector('simple',   coalesce(NEW.song_title,        '')), 'A') ||
    setweight(to_tsvector('simple',   coalesce(NEW.keyword_styles,    '')), 'B') ||
    setweight(to_tsvector('english',  coalesce(NEW.style_description, '')), 'C') ||
    setweight(to_tsvector('english',  coalesce(NEW.lyrics,            '')), 'D');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- 3. Attach trigger — fires on INSERT and on UPDATE of any FTS-relevant column
CREATE TRIGGER songs_fts_trigger
  BEFORE INSERT OR UPDATE OF song_title, keyword_styles, style_description, lyrics
  ON saved_songs
  FOR EACH ROW EXECUTE FUNCTION songs_fts_update();--> statement-breakpoint

-- 4. Backfill: compute fts_vector for every existing row
--    Touch updated_at so the trigger also fires going forward if any UPDATE is issued.
UPDATE saved_songs SET
  fts_vector =
    setweight(to_tsvector('simple',   coalesce(song_title,        '')), 'A') ||
    setweight(to_tsvector('simple',   coalesce(keyword_styles,    '')), 'B') ||
    setweight(to_tsvector('english',  coalesce(style_description, '')), 'C') ||
    setweight(to_tsvector('english',  coalesce(lyrics,            '')), 'D');--> statement-breakpoint

-- 5. Indexes

-- 5a. GIN full-text search index — active songs only
CREATE INDEX idx_songs_fts
  ON saved_songs USING gin (fts_vector)
  WHERE is_deleted = false;--> statement-breakpoint

-- 5b. Most-recently-opened listing per user
CREATE INDEX idx_songs_user_updated
  ON saved_songs (user_id, last_opened_at DESC NULLS LAST)
  WHERE is_deleted = false;--> statement-breakpoint

-- 5c. Starred songs per user
CREATE INDEX idx_songs_user_starred
  ON saved_songs (user_id)
  WHERE is_deleted = false AND is_starred = true;--> statement-breakpoint

-- 5d. Songs by user + folder (folder browser)
CREATE INDEX idx_songs_user_folder
  ON saved_songs (user_id, folder_id)
  WHERE is_deleted = false;--> statement-breakpoint

-- 5e. Unfinished songs (no lyrics yet) per user
CREATE INDEX idx_songs_user_unfinished
  ON saved_songs (user_id)
  WHERE is_deleted = false AND lyrics = '';--> statement-breakpoint

-- 5f. Search-tags GIN index
CREATE INDEX idx_songs_search_tags
  ON saved_songs USING gin (search_tags)
  WHERE search_tags IS NOT NULL;--> statement-breakpoint

-- 5g. Stale / un-indexed songs (need an indexing pass)
CREATE INDEX idx_songs_stale
  ON saved_songs (id)
  WHERE is_deleted = false AND last_indexed_at IS NULL;--> statement-breakpoint
