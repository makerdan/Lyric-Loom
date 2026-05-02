ALTER TABLE "song_branches" ADD COLUMN "parent_snapshot_id" integer;--> statement-breakpoint
ALTER TABLE "song_branches" ADD CONSTRAINT "song_branches_parent_snapshot_id_song_snapshots_id_fk" FOREIGN KEY ("parent_snapshot_id") REFERENCES "public"."song_snapshots"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "song_branches_parent_snapshot_id_idx" ON "song_branches" USING btree ("parent_snapshot_id");--> statement-breakpoint
-- Backfill existing non-main branches using the timestamp heuristic: the most
-- recent snapshot on any other branch of the same song with created_at <= the
-- branch's created_at. Idempotent (only updates rows where the column is NULL).
UPDATE "song_branches" b
SET "parent_snapshot_id" = (
  SELECT s."id" FROM "song_snapshots" s
  JOIN "song_branches" b2 ON s."branch_id" = b2."id"
  WHERE b2."song_id" = b."song_id"
    AND b2."id" <> b."id"
    AND s."created_at" <= b."created_at"
  ORDER BY s."created_at" DESC
  LIMIT 1
)
WHERE b."is_main" = false AND b."parent_snapshot_id" IS NULL;
