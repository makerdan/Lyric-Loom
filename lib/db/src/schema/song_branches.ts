import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  index,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

import { savedSongs } from "./saved_songs";

export const songBranches = pgTable(
  "song_branches",
  {
    id: serial("id").primaryKey(),
    songId: integer("song_id")
      .notNull()
      .references(() => savedSongs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    isMain: boolean("is_main").notNull().default(false),
    snapshotCounter: integer("snapshot_counter").notNull().default(0),
    parentSnapshotId: integer("parent_snapshot_id").references(
      (): AnyPgColumn => songSnapshots.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("song_branches_song_id_idx").on(table.songId),
    index("song_branches_parent_snapshot_id_idx").on(table.parentSnapshotId),
  ],
);

export const songSnapshots = pgTable(
  "song_snapshots",
  {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => songBranches.id, { onDelete: "cascade" }),
    sequenceNumber: integer("sequence_number").notNull(),
    label: text("label").notNull(),
    lyrics: text("lyrics").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("song_snapshots_branch_id_idx").on(table.branchId)],
);

export const insertSongBranchSchema = createInsertSchema(songBranches).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertSongSnapshotSchema = createInsertSchema(songSnapshots).omit({
  id: true,
  createdAt: true,
});

export type SongBranch = typeof songBranches.$inferSelect;
export type SongSnapshot = typeof songSnapshots.$inferSelect;
export type InsertSongBranch = z.infer<typeof insertSongBranchSchema>;
export type InsertSongSnapshot = z.infer<typeof insertSongSnapshotSchema>;
