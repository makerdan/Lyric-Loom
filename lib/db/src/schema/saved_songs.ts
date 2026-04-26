import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const savedSongs = pgTable("saved_songs", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  songTitle: text("song_title").notNull().default(""),
  lyrics: text("lyrics").notNull().default(""),
  keywordStyles: text("keyword_styles").notNull().default(""),
  styleDescription: text("style_description").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const insertSavedSongSchema = createInsertSchema(savedSongs).omit({
  id: true,
  createdAt: true,
});

export type SavedSong = typeof savedSongs.$inferSelect;
export type InsertSavedSong = z.infer<typeof insertSavedSongSchema>;
