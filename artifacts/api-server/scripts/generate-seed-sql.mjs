/**
 * Reads the spreadsheet and outputs INSERT SQL to stdout.
 * Usage: node scripts/generate-seed-sql.mjs | psql "$DATABASE_URL"
 */

import ExcelJS from "exceljs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SPREADSHEET_PATH = path.resolve(
  __dirname,
  "../../../attached_assets/Suno_AI_Music_Keywords_Database_(06.11.2025)_1777148560704.xlsx",
);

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

function escape(val) {
  if (val === null || val === undefined) return "NULL";
  const s = String(val).trim();
  if (s === "") return "NULL";
  return "'" + s.replace(/'/g, "''") + "'";
}

function escapeInt(val) {
  if (val === null || val === undefined) return "NULL";
  return String(val);
}

async function main() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(SPREADSHEET_PATH);
  const ws = wb.worksheets[0];

  const headers = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => {
    headers[col - 1] = String(cell.value || "");
  });

  process.stderr.write(`Headers: ${JSON.stringify(headers)}\n`);

  let count = 0;
  const rows = [];

  ws.eachRow({ includeEmpty: false }, (row, rowNum) => {
    if (rowNum === 1) return;
    const obj = {};
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      obj[headers[col - 1]] = cell.value;
    });
    rows.push(obj);
  });

  process.stderr.write(`Total data rows: ${rows.length}\n`);

  const BATCH_SIZE = 500;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);
    const valueRows = [];

    for (const row of batch) {
      const keyword = row["Keyword:"];
      if (!keyword || String(keyword).trim() === "") continue;

      const kw = escape(keyword);
      const definition = escape(row["Description:"] ?? "");
      const elementType = escape(row["Element Type:"]);
      const tier = escapeInt(getTierValue(row["Tier"]));
      const subElement = escape(row["Sub-Element:"]);
      const verified = escape(row["Verified"]);
      const characterizedBy = escape(row["Characterized By:"]);
      const dynamicCombo = escape(row["Dynamic/Combo"]);
      const source = escape(row["Source"]);
      const notes = escape(row["Notes:"]);

      valueRows.push(
        `(${kw}, ${definition}, ${elementType}, ${tier}, ${subElement}, ${verified}, ${characterizedBy}, ${dynamicCombo}, ${source}, ${notes})`,
      );
      count++;
    }

    if (valueRows.length > 0) {
      process.stdout.write(
        `INSERT INTO terms (keyword, definition, element_type, tier, sub_element, verified, characterized_by, dynamic_combo, source, notes) VALUES\n` +
          valueRows.join(",\n") +
          `\nON CONFLICT ON CONSTRAINT terms_keyword_tier_element_type_unique DO NOTHING;\n\n`,
      );
    }

    process.stderr.write(`  Generated ${Math.min(i + BATCH_SIZE, rows.length)} / ${rows.length}\n`);
  }

  process.stderr.write(`Done. Generated SQL for ${count} rows.\n`);
}

main().catch((err) => {
  process.stderr.write(`Error: ${err.message}\n`);
  process.exit(1);
});
