-- Persist the folder name at the time a song is trashed so the trash UI can
-- display "from Folder X (deleted)" even after the folder row is gone.
-- This denormalized column is written once at delete time (both for individual
-- song deletes and for bulk soft-deletes triggered by a folder delete).

ALTER TABLE saved_songs
  ADD COLUMN IF NOT EXISTS original_folder_name text;
