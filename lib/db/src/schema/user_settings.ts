import { pgTable, serial, text, timestamp, boolean, unique } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const userSettings = pgTable(
  "user_settings",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    displayName: text("display_name"),
    emailNotifications: boolean("email_notifications").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),

    // Profile
    profileImage: text("profile_image"),

    // Appearance
    fontSize: text("font_size").notNull().default("medium"),
    theme: text("theme").notNull().default("system"),
    colorAccent: text("color_accent").notNull().default("blue"),
    customAccentHex: text("custom_accent_hex"),
    compactMode: boolean("compact_mode").notNull().default(false),

    // AI & Writing
    defaultTone: text("default_tone").notNull().default("neutral"),
    defaultGenre: text("default_genre").notNull().default("none"),
    defaultModel: text("default_model"),
    responseLength: text("response_length").notNull().default("medium"),
    language: text("language").notNull().default("English"),
    emojiInLyrics: text("emoji_in_lyrics").notNull().default("off"),
    genreWeighting: boolean("genre_weighting").notNull().default(false),

    // AI Post-Processing
    filterCliches: boolean("filter_cliches").notNull().default(true),
    quickAnswer: boolean("quick_answer").notNull().default(false),

    // Suno
    sunoProfileUrl: text("suno_profile_url"),
    defaultInstrumental: boolean("default_instrumental").notNull().default(false),

    // Studio Session Behavior
    autoSave: boolean("auto_save").notNull().default(true),
    showWordCount: boolean("show_word_count").notNull().default(false),
    lineNumbers: boolean("line_numbers").notNull().default(false),
    spellcheck: boolean("spellcheck").notNull().default(true),
    showExcludeStyles: boolean("show_exclude_styles").notNull().default(false),
    lineageViewMode: text("lineage_view_mode").notNull().default("snapshot"),

    // Accessibility
    reduceMotion: boolean("reduce_motion").notNull().default(false),
    highContrast: boolean("high_contrast").notNull().default(false),
    dyslexiaFont: boolean("dyslexia_font").notNull().default(false),

    // Keyboard Shortcuts — JSON blob of per-action binding overrides
    shortcutOverrides: text("shortcut_overrides"),

    // Bookmarked style terms — JSON blob of ScoredTerm objects
    bookmarkedStyles: text("bookmarked_styles"),
  },
  (t) => [unique("user_settings_user_id_unique").on(t.userId)],
);

export const insertUserSettingsSchema = createInsertSchema(userSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type UserSettings = typeof userSettings.$inferSelect;
export type InsertUserSettings = z.infer<typeof insertUserSettingsSchema>;
