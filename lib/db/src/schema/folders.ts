import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  pgEnum,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const folderSortOrderEnum = pgEnum("folder_sort_order", [
  "name_asc",
  "name_desc",
  "newest",
  "oldest",
]);

export const folders = pgTable("folders", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  parentId: integer("parent_id"),
  name: text("name").notNull(),
  color: text("color").notNull().default("#6366f1"),
  icon: text("icon").notNull().default("📁"),
  sortOrder: folderSortOrderEnum("sort_order").notNull().default("newest"),
  isSmart: boolean("is_smart").notNull().default(false),
  smartFilter: jsonb("smart_filter"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const insertFolderSchema = createInsertSchema(folders).omit({
  id: true,
  createdAt: true,
});

export type Folder = typeof folders.$inferSelect;
export type InsertFolder = z.infer<typeof insertFolderSchema>;
