import { pool } from "@workspace/db";

const TTL_MS = 5 * 60 * 1000;

interface LookupRow {
  surface: string;
  canonical: string;
  category: string;
  term_id: number;
}

let _cache: Map<string, LookupRow[]> | null = null;
let _cacheExpires = 0;

async function loadCache(): Promise<Map<string, LookupRow[]>> {
  const now = Date.now();
  if (_cache && now < _cacheExpires) return _cache;

  const res = await pool.query<LookupRow>(
    "SELECT surface, canonical, category, term_id FROM term_lookup",
  );

  const map = new Map<string, LookupRow[]>();
  for (const row of res.rows) {
    const key = row.surface.toLowerCase();
    const existing = map.get(key) ?? [];
    existing.push(row);
    map.set(key, existing);
  }

  _cache = map;
  _cacheExpires = now + TTL_MS;
  return map;
}

export function invalidateTermCache(): void {
  _cache = null;
  _cacheExpires = 0;
}

export async function resolveSurface(surface: string, category?: string): Promise<string | null> {
  const map = await loadCache();
  const rows = map.get(surface.toLowerCase());
  if (!rows || rows.length === 0) return null;
  if (category) {
    const match = rows.find((r) => r.category === category);
    return match?.canonical ?? null;
  }
  return rows[0].canonical;
}

export async function resolveSurfaces(
  surfaces: string[],
  category?: string,
): Promise<Map<string, string>> {
  const map = await loadCache();
  const result = new Map<string, string>();
  for (const surface of surfaces) {
    const key = surface.toLowerCase();
    const rows = map.get(key);
    if (!rows || rows.length === 0) continue;
    const row = category ? rows.find((r) => r.category === category) : rows[0];
    if (row) result.set(surface, row.canonical);
  }
  return result;
}

export async function extractTagsFromQuery(query: string): Promise<string[]> {
  const map = await loadCache();

  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9&'\-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const tags: string[] = [];
  const usedIndices = new Set<number>();

  for (let i = 0; i < tokens.length; i++) {
    if (usedIndices.has(i)) continue;

    const maxLen = Math.min(3, tokens.length - i);
    let matched = false;

    for (let len = maxLen; len >= 1; len--) {
      const ngram = tokens.slice(i, i + len).join(" ");
      const rows = map.get(ngram);
      if (rows && rows.length > 0) {
        const canonical = rows[0].canonical;
        if (!tags.includes(canonical)) tags.push(canonical);
        for (let j = i; j < i + len; j++) usedIndices.add(j);
        matched = true;
        break;
      }
    }

    if (!matched) usedIndices.add(i);
  }

  return tags;
}
