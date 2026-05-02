CREATE TABLE "generation_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"draft_session_id" text,
	"song_id" integer,
	"branch_id" integer,
	"snapshot_id" integer,
	"parent_record_id" integer,
	"prompt" text NOT NULL,
	"model" text NOT NULL,
	"settings" jsonb NOT NULL,
	"retrieved_terms" jsonb NOT NULL,
	"response" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "add_on_credits" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"credit_type" text NOT NULL,
	"remaining" integer DEFAULT 0 NOT NULL,
	"granted" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone,
	"stripe_payment_intent_id" text,
	"stripe_checkout_session_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "add_on_credits_session_unique" UNIQUE("stripe_checkout_session_id")
);
--> statement-breakpoint
CREATE TABLE "billing_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"stripe_event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_events_stripe_event_unique" UNIQUE("stripe_event_id")
);
--> statement-breakpoint
CREATE TABLE "byok_keys" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"provider" text NOT NULL,
	"encrypted_key" text NOT NULL,
	"key_hint" text NOT NULL,
	"validated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "byok_keys_user_provider_unique" UNIQUE("user_id","provider")
);
--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"tier" text DEFAULT 'free' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"interval" text,
	"stripe_customer_id" text,
	"stripe_subscription_id" text,
	"stripe_price_id" text,
	"current_period_start" timestamp with time zone,
	"current_period_end" timestamp with time zone,
	"cancel_at_period_end" boolean DEFAULT false NOT NULL,
	"canceled_at" timestamp with time zone,
	"byok_discount" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscriptions_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "usage_counters" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"period_key" text NOT NULL,
	"counter_type" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_counters_user_period_type_unique" UNIQUE("user_id","period_key","counter_type")
);
--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "suno_profile_url" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "default_instrumental" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_songs" ADD COLUMN "explainer" jsonb;--> statement-breakpoint
ALTER TABLE "saved_songs" ADD COLUMN "explainer_generated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "generation_records" ADD CONSTRAINT "generation_records_song_id_saved_songs_id_fk" FOREIGN KEY ("song_id") REFERENCES "public"."saved_songs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_records" ADD CONSTRAINT "generation_records_branch_id_song_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."song_branches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_records" ADD CONSTRAINT "generation_records_snapshot_id_song_snapshots_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "public"."song_snapshots"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "generation_records_user_id_idx" ON "generation_records" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "generation_records_song_id_idx" ON "generation_records" USING btree ("song_id");--> statement-breakpoint
CREATE INDEX "generation_records_branch_id_idx" ON "generation_records" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX "generation_records_snapshot_id_idx" ON "generation_records" USING btree ("snapshot_id");--> statement-breakpoint
CREATE INDEX "generation_records_draft_session_id_idx" ON "generation_records" USING btree ("draft_session_id");--> statement-breakpoint
CREATE INDEX "add_on_credits_user_type_idx" ON "add_on_credits" USING btree ("user_id","credit_type");--> statement-breakpoint
CREATE INDEX "subscriptions_stripe_customer_idx" ON "subscriptions" USING btree ("stripe_customer_id");--> statement-breakpoint
CREATE INDEX "subscriptions_stripe_subscription_idx" ON "subscriptions" USING btree ("stripe_subscription_id");--> statement-breakpoint
CREATE INDEX "usage_counters_user_period_idx" ON "usage_counters" USING btree ("user_id","period_key");