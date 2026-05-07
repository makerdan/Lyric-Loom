-- Down migration: Stage 5 Indexer Cost Log rollback
-- Drops the indexer_cost_log table and its indexes.

DROP TABLE IF EXISTS indexer_cost_log;
