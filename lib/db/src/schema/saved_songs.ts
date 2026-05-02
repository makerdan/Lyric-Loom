import { pgTable, serial, text, timestamp, integer, boolean, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

import { folders } from "./folders";

export const savedSongs = pgTable(
  "saved_songs",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    songTitle: text("song_title").notNull().default(""),
    lyrics: text("lyrics").notNull().default(""),
    keywordStyles: text("keyword_styles").notNull().default(""),
    styleDescription: text("style_description").notNull().default(""),
    notes: text("notes").notNull().default(""),
    excludeStyles: text("exclude_styles").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    folderId: integer("folder_id").references(() => folders.id, { onDelete: "set null" }),
    isStarred: boolean("is_starred").notNull().default(false),
    lastOpenedAt: timestamp("last_opened_at", { withTimezone: true }),
    isDeleted: boolean("is_deleted").notNull().default(false),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    originalFolderId: integer("original_folder_id"),
  },
  (table) => [
    index("saved_songs_user_id_idx").on(table.userId),
    index("saved_songs_folder_id_idx").on(table.folderId),
  ],
);

export const insertSavedSongSchema = createInsertSchema(savedSongs).omit({
  id: true,
  createdAt: true,
  isStarred: true,
  lastOpenedAt: true,
  isDeleted: true,
  deletedAt: true,
  originalFolderId: true,
});

export type SavedSong = typeof savedSongs.$inferSelect;
export type InsertSavedSong = z.infer<typeof insertSavedSongSchema>;
