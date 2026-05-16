import {
  pgTable,
  serial,
  text,
  timestamp,
  integer,
  boolean,
  index,
  jsonb,
  customType,
  smallint,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

import { folders } from "./folders";

export interface ExplainerSectionEntry {
  text: string;
  fingerprint: string;
}

export interface ExplainerLineEntry {
  paraphrase: string;
  quote: string;
}

export interface SongExplainer {
  songSummary: string;
  songFingerprint: string;
  sections: Record<string, ExplainerSectionEntry>;
  lines: Record<string, ExplainerLineEntry>;
  modelUsed?: string;
}

// tsvector is not a built-in drizzle type; use customType to carry the column
// in the schema without drizzle ever trying to read or write its value.
const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

// pgvector vector(1536) type — serialises to/from the "[f1,f2,...]" wire format.
const vector1536 = customType<{ data: number[]; driverData: string }>({
  dataType() {
    return "vector(1536)";
  },
  toDriver(value: number[]): string {
    return `[${value.join(",")}]`;
  },
  fromDriver(value: string): number[] {
    return value.slice(1, -1).split(",").map(Number);
  },
});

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
    originalFolderName: text("original_folder_name"),
    explainer: jsonb("explainer").$type<SongExplainer>(),
    explainerGeneratedAt: timestamp("explainer_generated_at", { withTimezone: true }),
    sunoUrls: text("suno_urls").array(),

    /** When true, this row is a lightweight idea note rather than a full song. */
    isIdea: boolean("is_idea").notNull().default(false),

    // -------------------------------------------------------------------------
    // Search Stage 2 columns — populated exclusively by the songs_fts_trigger.
    // NEVER read or write fts_vector from application code; it is trigger-only.
    // -------------------------------------------------------------------------

    /** Managed by songs_fts_trigger. DO NOT write from application code. */
    searchVector: tsvector("search_vector"),

    /** User-supplied or indexer-assigned tag strings for faceted search. */
    searchTags: text("search_tags").array(),

    /** Timestamp of the last successful indexing pass (ingestion pipeline). */
    lastIndexedAt: timestamp("last_indexed_at", { withTimezone: true }),

    /** Monotonically increasing version of the indexing logic last applied. */
    indexerVersion: smallint("indexer_version"),

    /**
     * Version of the LLM tag-extraction prompt that produced search_tags.
     * 0 = never indexed by the LLM pipeline (deterministic only or unindexed).
     * Bump TAG_EXTRACTION_PROMPT_VERSION in server/indexer/prompts.ts to
     * schedule a full re-index for all songs on the next background pass.
     */
    tagPromptVersion: smallint("tag_prompt_version").notNull().default(0),

    // -------------------------------------------------------------------------
    // Search Stage 5 columns — vector embeddings for semantic similarity search.
    // Populated by the background indexer; null until first embedding pass.
    // -------------------------------------------------------------------------

    /** 1536-d embedding of (song_title + "\n\n" + lyrics), by text-embedding-3-small. */
    lyricEmbedding: vector1536("lyric_embedding"),

    /** 1536-d embedding of (keyword_styles + "\n\n" + style_description), by text-embedding-3-small. */
    styleEmbedding: vector1536("style_embedding"),

    /** Model name used to produce the stored embeddings (e.g. "text-embedding-3-small"). */
    embeddingModel: text("embedding_model"),

    /**
     * Monotonically increasing version of the embedding logic last applied.
     * Bump EMBEDDING_VERSION in artifacts/api-server/src/indexer/index.ts to
     * force a full re-embed on the next background pass.
     */
    embeddingVersion: smallint("embedding_version"),

    /** MD5 of the lyric corpus at the time lyric_embedding was computed. */
    indexedLyricHash: text("indexed_lyric_hash"),

    /** MD5 of the style corpus at the time style_embedding was computed. */
    indexedStyleHash: text("indexed_style_hash"),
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
  searchVector: true,
  searchTags: true,
  lastIndexedAt: true,
  indexerVersion: true,
  tagPromptVersion: true,
  lyricEmbedding: true,
  styleEmbedding: true,
  embeddingModel: true,
  embeddingVersion: true,
  indexedLyricHash: true,
  indexedStyleHash: true,
});

export type SavedSong = typeof savedSongs.$inferSelect;
export type InsertSavedSong = z.infer<typeof insertSavedSongSchema>;
