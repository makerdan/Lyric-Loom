-- Standardise the FTS column name from fts_vector → search_vector across the
-- entire schema so the Drizzle schema file and route code agree on one name.
-- This resolves the discrepancy introduced by migration 0014 (fts_vector) vs
-- the route code in songs.ts that already references search_vector.

-- 1. Rename the column
ALTER TABLE saved_songs RENAME COLUMN fts_vector TO search_vector;--> statement-breakpoint

-- 2. Replace the trigger function to write to NEW.search_vector
CREATE OR REPLACE FUNCTION songs_fts_update() RETURNS trigger AS $$
BEGIN
  NEW.search_vector :=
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

-- 3. Drop and recreate the existing GIN index (now on search_vector)
DROP INDEX IF EXISTS idx_songs_fts;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_songs_search_vector
  ON saved_songs USING gin (search_vector)
  WHERE is_deleted = false;--> statement-breakpoint
