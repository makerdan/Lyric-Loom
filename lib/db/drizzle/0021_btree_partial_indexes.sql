-- Missing B-tree / partial indexes for common access patterns.
-- All use IF NOT EXISTS so the migration is idempotent.

-- folders.parent_id — accelerates the recursive folder CTE in the structured search layer
CREATE INDEX IF NOT EXISTS idx_folders_parent_id
  ON folders (parent_id)
  WHERE parent_id IS NOT NULL;--> statement-breakpoint

-- saved_songs(user_id, created_at DESC) — newest-first listing for active songs
CREATE INDEX IF NOT EXISTS idx_songs_user_created
  ON saved_songs (user_id, created_at DESC)
  WHERE is_deleted = false;--> statement-breakpoint

-- generation_records.model — supports model: filter in the structured search layer
CREATE INDEX IF NOT EXISTS idx_gen_records_model
  ON generation_records (user_id, model)
  WHERE song_id IS NOT NULL;--> statement-breakpoint

-- saved_songs.is_idea (partial) — used by is:idea filter
CREATE INDEX IF NOT EXISTS idx_songs_is_idea
  ON saved_songs (user_id)
  WHERE is_deleted = false AND is_idea = true;--> statement-breakpoint

-- knowledge_docs(is_system, is_active) — used by knowledge-doc fetching queries
CREATE INDEX IF NOT EXISTS idx_knowledge_docs_system_active
  ON knowledge_docs (is_system, is_active);--> statement-breakpoint
