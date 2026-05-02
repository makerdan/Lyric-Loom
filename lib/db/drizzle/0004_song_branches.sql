CREATE TABLE "song_branches" (
	"id" serial PRIMARY KEY NOT NULL,
	"song_id" integer NOT NULL,
	"name" text NOT NULL,
	"is_main" boolean DEFAULT false NOT NULL,
	"snapshot_counter" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "song_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"branch_id" integer NOT NULL,
	"sequence_number" integer NOT NULL,
	"label" text NOT NULL,
	"lyrics" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "song_branches" ADD CONSTRAINT "song_branches_song_id_saved_songs_id_fk" FOREIGN KEY ("song_id") REFERENCES "public"."saved_songs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song_snapshots" ADD CONSTRAINT "song_snapshots_branch_id_song_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."song_branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "song_branches_song_id_idx" ON "song_branches" USING btree ("song_id");--> statement-breakpoint
CREATE INDEX "song_snapshots_branch_id_idx" ON "song_snapshots" USING btree ("branch_id");