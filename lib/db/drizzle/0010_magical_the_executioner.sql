CREATE TABLE "studio_autosave" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_autosave_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "song_branches" ADD COLUMN "parent_snapshot_id" integer;--> statement-breakpoint
ALTER TABLE "song_branches" ADD CONSTRAINT "song_branches_parent_snapshot_id_song_snapshots_id_fk" FOREIGN KEY ("parent_snapshot_id") REFERENCES "public"."song_snapshots"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "song_branches_parent_snapshot_id_idx" ON "song_branches" USING btree ("parent_snapshot_id");