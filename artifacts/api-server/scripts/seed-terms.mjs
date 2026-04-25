/**
 * Seed the terms table from the Suno AI Music Keywords spreadsheet.
 * Run with: node artifacts/api-server/scripts/seed-terms.mjs
 */

import ExcelJS from "exceljs";
import pg from "pg";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const SPREADSHEET_PATH = path.resolve(
  __dirname,
  "../../../attached_assets/Suno_AI_Music_Keywords_Database_(06.11.2025)_1777148560704.xlsx",
);

async function runMigrations(client) {
  console.log("Running migrations...");

  await client.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);

  await client.query(`ALTER TABLE terms ADD COLUMN IF NOT EXISTS tier integer`);
  await client.query(`ALTER TABLE terms ADD COLUMN IF NOT EXISTS element_type text`);
  await client.query(`ALTER TABLE terms ADD COLUMN IF NOT EXISTS sub_element text`);
  await client.query(`ALTER TABLE terms ADD COLUMN IF NOT EXISTS verified text`);
  await client.query(`ALTER TABLE terms ADD COLUMN IF NOT EXISTS characterized_by text`);
  await client.query(`ALTER TABLE terms ADD COLUMN IF NOT EXISTS dynamic_combo text`);
  await client.query(`ALTER TABLE terms ADD COLUMN IF NOT EXISTS source text`);
  await client.query(`ALTER TABLE terms ADD COLUMN IF NOT EXISTS notes text`);

  await client.query(`
    DO $$ BEGIN
      ALTER TABLE terms DROP CONSTRAINT terms_keyword_unique;
    EXCEPTION WHEN undefined_object THEN NULL;
    END $$
  `);

  await client.query(`
    DO $$ BEGIN
      ALTER TABLE terms ADD CONSTRAINT terms_keyword_tier_element_type_unique
        UNIQUE (keyword, tier, element_type);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS terms_fts_idx
    ON terms USING gin(
      to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,''))
    )
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS terms_keyword_trgm_idx
    ON terms USING gin(keyword gin_trgm_ops)
  `);

  await client.query(`CREATE INDEX IF NOT EXISTS terms_tier_idx ON terms (tier)`);
  await client.query(`CREATE INDEX IF NOT EXISTS terms_element_type_idx ON terms (element_type)`);
  await client.query(
    `CREATE INDEX IF NOT EXISTS terms_tier_element_type_idx ON terms (tier, element_type)`,
  );

  console.log("Migrations complete.");
}

function getTierValue(cell) {
  if (!cell) return null;
  if (typeof cell === "number") return cell;
  if (typeof cell === "object" && cell !== null && "result" in cell) {
    const r = cell.result;
    if (typeof r === "number") return r;
    if (typeof r === "string" && r !== "Unclassified") {
      const n = parseInt(r, 10);
      return isNaN(n) ? null : n;
    }
    return null;
  }
  if (typeof cell === "string") {
    const n = parseInt(cell, 10);
    return isNaN(n) ? null : n;
  }
  return null;
}

function str(val) {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s === "" ? null : s;
}

async function readSpreadsheet() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(SPREADSHEET_PATH);
  const ws = wb.worksheets[0];

  const headers = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => {
    headers[col - 1] = String(cell.value || "");
  });

  console.log("Headers:", headers);

  const rows = [];
  ws.eachRow({ includeEmpty: false }, (row, rowNum) => {
    if (rowNum === 1) return;
    const obj = {};
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      obj[headers[col - 1]] = cell.value;
    });
    rows.push(obj);
  });

  return rows;
}

async function main() {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();

  try {
    await runMigrations(client);

    console.log("Reading spreadsheet...");
    const rows = await readSpreadsheet();
    console.log(`Found ${rows.length} rows in spreadsheet.`);

    let inserted = 0;
    let skipped = 0;
    let errors = 0;

    const BATCH_SIZE = 200;
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows.slice(i, i + BATCH_SIZE);
      const values = [];
      const placeholders = [];
      let paramIdx = 1;

      for (const row of batch) {
        const keyword = str(row["Keyword:"]);
        if (!keyword) {
          skipped++;
          continue;
        }

        const definition = str(row["Description:"]) ?? "";
        const elementType = str(row["Element Type:"]);
        const tier = getTierValue(row["Tier"]);
        const subElement = str(row["Sub-Element:"]);
        const verified = str(row["Verified"]);
        const characterizedBy = str(row["Characterized By:"]);
        const dynamicCombo = str(row["Dynamic/Combo"]);
        const source = str(row["Source"]);
        const notes = str(row["Notes:"]);

        placeholders.push(
          `($${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++})`,
        );
        values.push(
          keyword,
          definition,
          elementType,
          tier,
          subElement,
          verified,
          characterizedBy,
          dynamicCombo,
          source,
          notes,
        );
      }

      if (placeholders.length === 0) continue;

      try {
        const result = await client.query(
          `INSERT INTO terms (keyword, definition, element_type, tier, sub_element, verified, characterized_by, dynamic_combo, source, notes)
           VALUES ${placeholders.join(", ")}
           ON CONFLICT ON CONSTRAINT terms_keyword_tier_element_type_unique DO NOTHING
           RETURNING id`,
          values,
        );
        inserted += result.rowCount ?? 0;
        skipped += batch.length - (result.rowCount ?? 0);
      } catch (err) {
        console.error(`Batch error at row ${i}:`, err.message);
        errors++;
        skipped += batch.length;
      }

      if ((i / BATCH_SIZE) % 5 === 0) {
        console.log(`  Progress: ${Math.min(i + BATCH_SIZE, rows.length)}/${rows.length}`);
      }
    }

    console.log(`\nSeed complete:`);
    console.log(`  Inserted: ${inserted}`);
    console.log(`  Skipped/conflict: ${skipped}`);
    console.log(`  Batch errors: ${errors}`);

    const countResult = await client.query(`SELECT count(*)::int AS count FROM terms`);
    console.log(`  Total terms in DB: ${countResult.rows[0].count}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
