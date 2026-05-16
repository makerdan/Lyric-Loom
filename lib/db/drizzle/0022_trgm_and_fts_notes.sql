-- pg_trgm extension + trigram index on song_title (FTS trigram fallback)
-- + Updated FTS trigger to cover notes (D-weight) and search_tags (D-weight)

-- 1. Enable pg_trgm
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint

-- 2. GIN trigram index on song_title — used by the FTS layer trigram fallback
--    when the tsquery produces zero results.
CREATE INDEX IF NOT EXISTS idx_songs_title_trgm
  ON saved_songs USING gin (song_title gin_trgm_ops)
  WHERE is_deleted = false;--> statement-breakpoint

-- 3. Replace the FTS trigger function to also index notes and search_tags.
--    'simple' for keyword fields (no stemming); 'english' for prose (stemmed).
CREATE OR REPLACE FUNCTION songs_fts_update() RETURNS trigger AS $$
BEGIN
  NEW.fts_vector :=
    setweight(to_tsvector('simple',   coalesce(NEW.song_title,        '')), 'A') ||
    setweight(to_tsvector('simple',   coalesce(NEW.keyword_styles,    '')), 'B') ||
    setweight(to_tsvector('english',  coalesce(NEW.style_description, '')), 'C') ||
    setweight(to_tsvector('english',  coalesce(NEW.lyrics,            '')), 'D') ||
    setweight(to_tsvector('english',  coalesce(NEW.notes,             '')), 'D') ||
    setweight(to_tsvector('simple',
      coalesce(array_to_string(NEW.search_tags, ' '), '')), 'D');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- 4. Drop the old trigger (column list was missing notes and search_tags)
--    and recreate it so it fires on the new columns too.
DROP TRIGGER IF EXISTS songs_fts_trigger ON saved_songs;--> statement-breakpoint

CREATE TRIGGER songs_fts_trigger
  BEFORE INSERT OR UPDATE OF
    song_title, keyword_styles, style_description, lyrics, notes, search_tags
  ON saved_songs
  FOR EACH ROW EXECUTE FUNCTION songs_fts_update();--> statement-breakpoint

-- 5. Backfill: recompute fts_vector for all non-deleted rows with the new formula.
UPDATE saved_songs SET
  fts_vector =
    setweight(to_tsvector('simple',   coalesce(song_title,        '')), 'A') ||
    setweight(to_tsvector('simple',   coalesce(keyword_styles,    '')), 'B') ||
    setweight(to_tsvector('english',  coalesce(style_description, '')), 'C') ||
    setweight(to_tsvector('english',  coalesce(lyrics,            '')), 'D') ||
    setweight(to_tsvector('english',  coalesce(notes,             '')), 'D') ||
    setweight(to_tsvector('simple',
      coalesce(array_to_string(search_tags, ' '), '')), 'D')
WHERE is_deleted = false;--> statement-breakpoint
