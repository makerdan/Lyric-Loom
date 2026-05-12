import { pgTable, serial, text, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const bracketTemplates = pgTable(
  "bracket_templates",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("bracket_templates_user_id_idx").on(table.userId)],
);

export const insertBracketTemplateSchema = createInsertSchema(bracketTemplates).omit({
  id: true,
  createdAt: true,
});

export type BracketTemplate = typeof bracketTemplates.$inferSelect;
export type InsertBracketTemplate = z.infer<typeof insertBracketTemplateSchema>;
