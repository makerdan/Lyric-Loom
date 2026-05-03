import { pgTable, serial, text, timestamp, integer, jsonb, unique } from "drizzle-orm/pg-core";

export const studioAutosave = pgTable(
  "studio_autosave",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    payload: jsonb("payload").notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("studio_autosave_user_id_unique").on(t.userId)],
);

export type StudioAutosaveRow = typeof studioAutosave.$inferSelect;
