ALTER TABLE "user_settings" ALTER COLUMN "default_genre" SET DEFAULT 'none';--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "default_model" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "genre_weighting" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "show_exclude_styles" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_songs" ADD COLUMN "exclude_styles" text DEFAULT '' NOT NULL;