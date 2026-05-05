CREATE TABLE "processed_refund_receipts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"refunded_at" timestamp with time zone DEFAULT now() NOT NULL
);
