CREATE TYPE "public"."folder_sort_order" AS ENUM('name_asc', 'name_desc', 'newest', 'oldest');--> statement-breakpoint
CREATE TABLE "user_verified_terms" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"term_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saved_songs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"song_title" text DEFAULT '' NOT NULL,
	"lyrics" text DEFAULT '' NOT NULL,
	"keyword_styles" text DEFAULT '' NOT NULL,
	"style_description" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"folder_id" integer,
	"is_starred" boolean DEFAULT false NOT NULL,
	"last_opened_at" timestamp with time zone,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"deleted_at" timestamp with time zone,
	"original_folder_id" integer
);
--> statement-breakpoint
CREATE TABLE "folders" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"parent_id" integer,
	"name" text NOT NULL,
	"color" text DEFAULT '#6366f1' NOT NULL,
	"icon" text DEFAULT '📁' NOT NULL,
	"sort_order" "folder_sort_order" DEFAULT 'newest' NOT NULL,
	"is_smart" boolean DEFAULT false NOT NULL,
	"smart_filter" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "terms" DROP CONSTRAINT "terms_keyword_unique";--> statement-breakpoint
ALTER TABLE "user_settings" ALTER COLUMN "email_notifications" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "terms" ADD COLUMN "tier" integer;--> statement-breakpoint
ALTER TABLE "terms" ADD COLUMN "element_type" text;--> statement-breakpoint
ALTER TABLE "terms" ADD COLUMN "sub_element" text;--> statement-breakpoint
ALTER TABLE "terms" ADD COLUMN "verified" text;--> statement-breakpoint
ALTER TABLE "terms" ADD COLUMN "characterized_by" text;--> statement-breakpoint
ALTER TABLE "terms" ADD COLUMN "dynamic_combo" text;--> statement-breakpoint
ALTER TABLE "terms" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "terms" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "profile_image" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "font_size" text DEFAULT 'medium' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "theme" text DEFAULT 'system' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "color_accent" text DEFAULT 'blue' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "custom_accent_hex" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "compact_mode" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "default_tone" text DEFAULT 'neutral' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "default_genre" text DEFAULT 'hip-hop' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "response_length" text DEFAULT 'medium' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "language" text DEFAULT 'English' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "emoji_in_lyrics" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "auto_save" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "show_word_count" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "line_numbers" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "spellcheck" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "reduce_motion" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "high_contrast" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "dyslexia_font" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_verified_terms" ADD CONSTRAINT "user_verified_terms_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "user_verified_terms_user_term_unique" ON "user_verified_terms" USING btree ("user_id","term_id");--> statement-breakpoint
CREATE INDEX "user_verified_terms_user_id_idx" ON "user_verified_terms" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "terms_tier_idx" ON "terms" USING btree ("tier");--> statement-breakpoint
CREATE INDEX "terms_element_type_idx" ON "terms" USING btree ("element_type");--> statement-breakpoint
CREATE INDEX "terms_tier_element_type_idx" ON "terms" USING btree ("tier","element_type");--> statement-breakpoint
CREATE UNIQUE INDEX "terms_keyword_tier_element_type_unique" ON "terms" USING btree ("keyword","tier","element_type");