-- Stage 3: Terms Vocabulary — `term` table, `term_lookup` materialized view, and refresh trigger
-- The `term` table is a separate vocabulary store for the search system.
-- It is NOT the existing `terms` table used by the Knowledge Base feature.

-- 1. Core vocabulary table
CREATE TABLE IF NOT EXISTS term (
  id          serial       PRIMARY KEY,
  canonical   text         NOT NULL,
  category    text         NOT NULL
    CONSTRAINT term_category_check
      CHECK (category IN (
        'genre', 'mood', 'tempo', 'theme', 'vocal',
        'production', 'key', 'suno_structural'
      )),
  parent_id   integer      REFERENCES term(id) ON DELETE SET NULL,
  aliases     text[]       NOT NULL DEFAULT '{}',
  created_at  timestamptz  NOT NULL DEFAULT now()
);--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS term_canonical_category_unique
  ON term (canonical, category);--> statement-breakpoint

-- GIN index on aliases array for fast alias membership checks
CREATE INDEX IF NOT EXISTS term_aliases_gin_idx
  ON term USING gin (aliases);--> statement-breakpoint

-- 2. Materialized view: one row per (alias-or-canonical, category) surface
CREATE MATERIALIZED VIEW IF NOT EXISTS term_lookup AS
  SELECT canonical AS surface, canonical, category, id AS term_id
    FROM term
  UNION ALL
  SELECT unnest(aliases) AS surface, canonical, category, id AS term_id
    FROM term
   WHERE cardinality(aliases) > 0;--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS term_lookup_surface_category_unique
  ON term_lookup (lower(surface), category);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS term_lookup_surface_idx
  ON term_lookup (lower(surface));--> statement-breakpoint

-- 3. Trigger function that refreshes term_lookup after any change to term
CREATE OR REPLACE FUNCTION refresh_term_lookup() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  REFRESH MATERIALIZED VIEW term_lookup;
  RETURN NULL;
END;
$$;--> statement-breakpoint

DROP TRIGGER IF EXISTS term_lookup_refresh ON term;--> statement-breakpoint

CREATE TRIGGER term_lookup_refresh
  AFTER INSERT OR UPDATE OR DELETE ON term
  FOR EACH STATEMENT
  EXECUTE FUNCTION refresh_term_lookup();--> statement-breakpoint
