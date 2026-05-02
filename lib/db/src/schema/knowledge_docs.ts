import { pgTable, serial, text, timestamp, boolean, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const knowledgeDocs = pgTable(
  "knowledge_docs",
  {
    id: serial("id").primaryKey(),
    // userId is nullable by design: system docs (isSystem=true) have userId=null and are
    // visible to all users but immutable (toggle/delete return 403). User-uploaded docs
    // have userId set and are only visible/mutable by their owner.
    userId: text("user_id"),
    title: text("title").notNull(),
    filename: text("filename").notNull(),
    content: text("content").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    isSystem: boolean("is_system").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("knowledge_docs_user_id_idx").on(table.userId)],
);

export const insertKnowledgeDocSchema = createInsertSchema(knowledgeDocs).omit({
  id: true,
  createdAt: true,
});

export type KnowledgeDoc = typeof knowledgeDocs.$inferSelect;
export type InsertKnowledgeDoc = z.infer<typeof insertKnowledgeDocSchema>;
