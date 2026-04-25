import { index, pgTable, serial, text, timestamp, integer, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const terms = pgTable(
  "terms",
  {
    id: serial("id").primaryKey(),
    keyword: text("keyword").notNull(),
    definition: text("definition").notNull(),
    category: text("category"),
    tier: integer("tier"),
    elementType: text("element_type"),
    subElement: text("sub_element"),
    verified: text("verified"),
    characterizedBy: text("characterized_by"),
    dynamicCombo: text("dynamic_combo"),
    source: text("source"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("terms_keyword_idx").on(table.keyword),
    index("terms_tier_idx").on(table.tier),
    index("terms_element_type_idx").on(table.elementType),
    index("terms_tier_element_type_idx").on(table.tier, table.elementType),
    uniqueIndex("terms_keyword_tier_element_type_unique").on(
      table.keyword,
      table.tier,
      table.elementType,
    ),
  ],
);

export const insertTermSchema = createInsertSchema(terms).omit({
  id: true,
  createdAt: true,
});

export type Term = typeof terms.$inferSelect;
export type InsertTerm = z.infer<typeof insertTermSchema>;
