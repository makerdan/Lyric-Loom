import { pgTable, serial, text, integer, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

import { songBranches } from "./song_branches";

export const coverArtAssets = pgTable(
  "cover_art_assets",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    storageKey: text("storage_key").notNull(),
    thumbStorageKey: text("thumb_storage_key"),
    mimeType: text("mime_type").notNull().default("image/png"),
    width: integer("width"),
    height: integer("height"),
    sourceType: text("source_type").notNull(),
    parentAssetId: integer("parent_asset_id"),
    modelId: text("model_id"),
    prompt: text("prompt"),
    costCredits: integer("cost_credits").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("cover_art_assets_user_id_idx").on(t.userId),
    index("cover_art_assets_user_created_idx").on(t.userId, t.createdAt),
  ],
);

export const branchCovers = pgTable(
  "branch_covers",
  {
    branchId: integer("branch_id")
      .primaryKey()
      .references(() => songBranches.id, { onDelete: "cascade" }),
    assetId: integer("asset_id")
      .notNull()
      .references(() => coverArtAssets.id, { onDelete: "cascade" }),
    attachedAt: timestamp("attached_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("branch_covers_asset_id_idx").on(t.assetId)],
);

export const coverArtFolders = pgTable(
  "cover_art_folders",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("cover_art_folders_user_id_idx").on(t.userId)],
);

export const coverArtAssetFolders = pgTable(
  "cover_art_asset_folder",
  {
    assetId: integer("asset_id")
      .primaryKey()
      .notNull()
      .references(() => coverArtAssets.id, { onDelete: "cascade" }),
    folderId: integer("folder_id")
      .notNull()
      .references(() => coverArtFolders.id, { onDelete: "cascade" }),
  },
  (t) => [index("cover_art_asset_folder_folder_id_idx").on(t.folderId)],
);

export const insertCoverArtAssetSchema = createInsertSchema(coverArtAssets).omit({
  id: true,
  createdAt: true,
  deletedAt: true,
});

export type CoverArtAsset = typeof coverArtAssets.$inferSelect;
export type InsertCoverArtAsset = z.infer<typeof insertCoverArtAssetSchema>;
export type BranchCover = typeof branchCovers.$inferSelect;
export type CoverArtFolder = typeof coverArtFolders.$inferSelect;
export type CoverArtAssetFolder = typeof coverArtAssetFolders.$inferSelect;
