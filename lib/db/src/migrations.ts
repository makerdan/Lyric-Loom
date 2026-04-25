import { sql } from "drizzle-orm";
import { db } from "./index";

export async function applyCustomMigrations(): Promise<void> {
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS terms_fts_idx
    ON terms
    USING gin(
      to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,''))
    )
  `);
}
