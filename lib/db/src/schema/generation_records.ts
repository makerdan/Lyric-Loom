import {
  pgTable,
  serial,
  text,
  integer,
  timestamp,
  index,
  jsonb,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

import { savedSongs } from "./saved_songs";
import { songBranches, songSnapshots } from "./song_branches";

export interface GenerationSettingsSnapshot {
  tone?: string;
  genre?: string;
  language?: string;
  responseLength?: string;
  emojiInLyrics?: string;
  genreWeighting?: boolean;
  filterCliches?: boolean;
  defaultInstrumental?: boolean;
}

export interface GenerationRetrievedTerm {
  id: number;
  keyword: string;
  category: string | null;
  tier: number | null;
  elementType: string | null;
}

export interface GenerationResponseSnapshot {
  songTitle: string;
  lyrics: string;
  keywordStyles: string;
  styleDescription: string;
  excludeStyles: string;
  alternativeTitles?: string[];
}

export const generationRecords = pgTable(
  "generation_records",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    draftSessionId: text("draft_session_id"),
    songId: integer("song_id").references(() => savedSongs.id, { onDelete: "cascade" }),
    branchId: integer("branch_id").references(() => songBranches.id, { onDelete: "set null" }),
    snapshotId: integer("snapshot_id").references(() => songSnapshots.id, { onDelete: "set null" }),
    parentRecordId: integer("parent_record_id").references(
      (): AnyPgColumn => generationRecords.id,
      { onDelete: "set null" },
    ),
    prompt: text("prompt").notNull(),
    model: text("model").notNull(),
    settings: jsonb("settings").$type<GenerationSettingsSnapshot>().notNull(),
    retrievedTerms: jsonb("retrieved_terms").$type<GenerationRetrievedTerm[]>().notNull(),
    response: jsonb("response").$type<GenerationResponseSnapshot>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("generation_records_user_id_idx").on(table.userId),
    index("generation_records_song_id_idx").on(table.songId),
    index("generation_records_branch_id_idx").on(table.branchId),
    index("generation_records_snapshot_id_idx").on(table.snapshotId),
    index("generation_records_draft_session_id_idx").on(table.draftSessionId),
  ],
);

export const insertGenerationRecordSchema = createInsertSchema(generationRecords).omit({
  id: true,
  createdAt: true,
});

export type GenerationRecord = typeof generationRecords.$inferSelect;
export type InsertGenerationRecord = z.infer<typeof insertGenerationRecordSchema>;
