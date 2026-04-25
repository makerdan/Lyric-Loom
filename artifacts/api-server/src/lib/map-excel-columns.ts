export type ExcelRow = Record<string, unknown>;

export type MappedTerm = {
  keyword: string;
  definition: string;
  category: string | null;
};

const KEYWORD_KEYS = [
  "keyword",
  "Keyword",
  "KEYWORD",
  "term",
  "Term",
  "TERM",
  "name",
  "Name",
  "NAME",
];
const DEFINITION_KEYS = [
  "definition",
  "Definition",
  "DEFINITION",
  "desc",
  "Desc",
  "DESC",
  "description",
  "Description",
  "DESCRIPTION",
  "meaning",
  "Meaning",
];
const CATEGORY_KEYS = [
  "category",
  "Category",
  "CATEGORY",
  "type",
  "Type",
  "TYPE",
  "genre",
  "Genre",
  "GENRE",
  "group",
  "Group",
];

function findColumn(row: ExcelRow, keys: string[]): string {
  for (const key of keys) {
    if (key in row) {
      const val = row[key];
      if (val !== null && val !== undefined) {
        return String(val).trim();
      }
    }
  }
  return "";
}

export function mapExcelRow(row: ExcelRow): MappedTerm | null {
  if (!row || typeof row !== "object") return null;

  const keyword = findColumn(row, KEYWORD_KEYS);
  const definition = findColumn(row, DEFINITION_KEYS);
  const category = findColumn(row, CATEGORY_KEYS) || null;

  if (!keyword || !definition) return null;

  return { keyword, definition, category };
}

export function mapExcelRows(rows: ExcelRow[]): {
  terms: MappedTerm[];
  skipped: number;
} {
  const terms: MappedTerm[] = [];
  let skipped = 0;

  for (const row of rows) {
    const mapped = mapExcelRow(row);
    if (mapped) {
      terms.push(mapped);
    } else {
      skipped++;
    }
  }

  return { terms, skipped };
}
