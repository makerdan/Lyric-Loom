import {
  pgTable,
  serial,
  text,
  timestamp,
  boolean,
  integer,
  unique,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    tier: text("tier").notNull().default("free"),
    status: text("status").notNull().default("active"),
    interval: text("interval"),
    stripeCustomerId: text("stripe_customer_id"),
    stripeSubscriptionId: text("stripe_subscription_id"),
    stripePriceId: text("stripe_price_id"),
    currentPeriodStart: timestamp("current_period_start", { withTimezone: true }),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
    byokDiscount: boolean("byok_discount").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("subscriptions_user_id_unique").on(t.userId),
    index("subscriptions_stripe_customer_idx").on(t.stripeCustomerId),
    index("subscriptions_stripe_subscription_idx").on(t.stripeSubscriptionId),
  ],
);

export const usageCounters = pgTable(
  "usage_counters",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    periodKey: text("period_key").notNull(),
    counterType: text("counter_type").notNull(),
    count: integer("count").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("usage_counters_user_period_type_unique").on(t.userId, t.periodKey, t.counterType),
    index("usage_counters_user_period_idx").on(t.userId, t.periodKey),
  ],
);

export const addOnCredits = pgTable(
  "add_on_credits",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    creditType: text("credit_type").notNull(),
    remaining: integer("remaining").notNull().default(0),
    granted: integer("granted").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    stripeCheckoutSessionId: text("stripe_checkout_session_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("add_on_credits_user_type_idx").on(t.userId, t.creditType),
    unique("add_on_credits_session_unique").on(t.stripeCheckoutSessionId),
  ],
);

export const byokKeys = pgTable(
  "byok_keys",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    provider: text("provider").notNull(),
    encryptedKey: text("encrypted_key").notNull(),
    keyHint: text("key_hint").notNull(),
    validatedAt: timestamp("validated_at", { withTimezone: true }),
    /** Last validation failure reason (cleared on success). */
    validationError: text("validation_error"),
    /** JSON-encoded array of model IDs the provider reported as available. */
    modelsAvailable: text("models_available"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("byok_keys_user_provider_unique").on(t.userId, t.provider)],
);

export const billingEvents = pgTable(
  "billing_events",
  {
    id: serial("id").primaryKey(),
    stripeEventId: text("stripe_event_id").notNull(),
    eventType: text("event_type").notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("billing_events_stripe_event_unique").on(t.stripeEventId)],
);

/**
 * Persistent ledger of receipt IDs that have already been refunded.
 * `refundConsumed` inserts here (inside the same transaction) and
 * short-circuits when the id already exists, making cross-request
 * double-refunds impossible even if planGate's request-level guard
 * is bypassed (e.g. retried jobs, load-balancer redelivery).
 */
export const processedRefundReceipts = pgTable("processed_refund_receipts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  refundedAt: timestamp("refunded_at", { withTimezone: true }).defaultNow().notNull(),
});

export const insertSubscriptionSchema = createInsertSchema(subscriptions).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type Subscription = typeof subscriptions.$inferSelect;
export type InsertSubscription = z.infer<typeof insertSubscriptionSchema>;
export type UsageCounter = typeof usageCounters.$inferSelect;
export type AddOnCredit = typeof addOnCredits.$inferSelect;
export type ByokKey = typeof byokKeys.$inferSelect;
