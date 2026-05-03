CREATE TABLE "branch_covers" (
        "branch_id" integer PRIMARY KEY NOT NULL,
        "asset_id" integer NOT NULL,
        "attached_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cover_art_assets" (
        "id" serial PRIMARY KEY NOT NULL,
        "user_id" text NOT NULL,
        "storage_key" text NOT NULL,
        "thumb_storage_key" text,
        "mime_type" text DEFAULT 'image/png' NOT NULL,
        "width" integer,
        "height" integer,
        "source_type" text NOT NULL,
        "parent_asset_id" integer,
        "model_id" text,
        "prompt" text,
        "cost_credits" integer DEFAULT 0 NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        "deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "user_settings" ALTER COLUMN "auto_save" SET DEFAULT true;--> statement-breakpoint
-- Backfill: every existing user rolls forward to the new default. The prior
-- default was false, so existing rows can't be distinguished between "user
-- accepted the default" and "user explicitly turned it off". Per product
-- intent ("default Autosave on for all users until they turn it off"), flip
-- everyone to true; users who don't want it can disable it from Settings.
UPDATE "user_settings" SET "auto_save" = true WHERE "auto_save" = false;--> statement-breakpoint
ALTER TABLE "branch_covers" ADD CONSTRAINT "branch_covers_branch_id_song_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."song_branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_covers" ADD CONSTRAINT "branch_covers_asset_id_cover_art_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."cover_art_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "branch_covers_asset_id_idx" ON "branch_covers" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "cover_art_assets_user_id_idx" ON "cover_art_assets" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "cover_art_assets_user_created_idx" ON "cover_art_assets" USING btree ("user_id","created_at");