-- Down migration: Stage 3 Terms Vocabulary rollback
-- Drops all objects added by 0015_terms_vocabulary.sql

DROP TRIGGER IF EXISTS term_lookup_refresh ON term;
DROP FUNCTION IF EXISTS refresh_term_lookup();
DROP MATERIALIZED VIEW IF EXISTS term_lookup;
DROP TABLE IF EXISTS term;
