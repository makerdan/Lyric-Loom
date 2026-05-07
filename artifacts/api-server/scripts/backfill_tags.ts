/**
 * Stage-4 Tag Backfill Script
 *
 * Processes all songs where last_indexed_at IS NULL in batches of BATCH_SIZE,
 * indexing up to CONCURRENCY songs in parallel within each batch.
 * Idempotent: re-running it after a partial failure is safe.
 *
 * Usage:
 *   DATABASE_URL=<url> OPENAI_API_KEY=<key> npx tsx artifacts/api-server/scripts/backfill_tags.ts
 *
 * Environment variables:
 *   DATABASE_URL   — required, Postgres connection string
 *   OPENAI_API_KEY — required if LLM enrichment is needed (unresolved keywords / long descriptions)
 *   CONCURRENCY    — max songs processed in parallel (default: 5)
 *   DRY_RUN        — if set to "1" or "true", logs which songs would be indexed but does nothing
 */

import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("ERROR: DATABASE_URL is not set");
  process.exit(1);
}

const DRY_RUN = process.env.DRY_RUN === "1" || process.env.DRY_RUN?.toLowerCase() === "true";
const _concurrencyRaw = parseInt(process.env.CONCURRENCY ?? "", 10);
const CONCURRENCY = Number.isFinite(_concurrencyRaw) && _concurrencyRaw > 0 ? _concurrencyRaw : 5;

const BATCH_SIZE = 100;
const LLM_TIMEOUT_MS = 8_000;
const INDEXER_VERSION = 4;
const TAG_EXTRACTION_PROMPT_VERSION = 1;
const MAX_TAGS = 10;

// Retry config for rate-limit (429) errors
const MAX_RETRY_ATTEMPTS = 5;
const BASE_RETRY_DELAY_MS = 2_000;

// ── Database connection ────────────────────────────────────────────────────

const pool = new pg.Pool({ connectionString: DATABASE_URL });

// ── Types ──────────────────────────────────────────────────────────────────

interface SongRow {
  id: number;
  song_title: string;
  keyword_styles: string;
  style_description: string;
}

interface TermRow {
  canonical: string;
  category: string;
}

interface LookupRow {
  surface: string;
  canonical: string;
}

interface Stats {
  processed: number;
  llmCalls: number;
  llmFailures: number;
  dryRunSeenIds: Set<number>;
}

// ── Utilities ──────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return msg.includes("429") || msg.includes("rate limit") || msg.includes("too many requests");
}

/**
 * Retry a function up to MAX_RETRY_ATTEMPTS times with exponential back-off
 * when it throws a rate-limit error.  All other errors are rethrown immediately.
 */
async function withRetry<T>(fn: () => Promise<T>, label: string): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isRateLimitError(err) || attempt >= MAX_RETRY_ATTEMPTS) {
        throw err;
      }
      const delayMs = BASE_RETRY_DELAY_MS * Math.pow(2, attempt - 1);
      console.warn(
        `  [retry] ${label}: rate-limited (attempt ${attempt}/${MAX_RETRY_ATTEMPTS}), waiting ${delayMs}ms…`,
      );
      await sleep(delayMs);
    }
  }
  throw lastErr;
}

// ── Vocabulary cache ────────────────────────────────────────────────────────

let _lookup: Map<string, string> | null = null;

async function getLookup(): Promise<Map<string, string>> {
  if (_lookup) return _lookup;
  const res = await pool.query<LookupRow>(
    "SELECT lower(surface) AS surface, canonical FROM term_lookup",
  );
  _lookup = new Map(res.rows.map((r) => [r.surface, r.canonical]));
  return _lookup;
}

function resolveKeywords(rawKeywords: string[]): { resolved: string[]; unresolved: string[] } {
  const lookup = _lookup!;
  const resolved: string[] = [];
  const unresolved: string[] = [];
  for (const kw of rawKeywords) {
    const canonical = lookup.get(kw.toLowerCase());
    if (canonical) {
      resolved.push(canonical);
    } else {
      unresolved.push(kw);
    }
  }
  return { resolved: [...new Set(resolved)], unresolved };
}

// ── LLM tag extraction ──────────────────────────────────────────────────────

async function buildVocabBlock(): Promise<string> {
  const res = await pool.query<TermRow>(
    "SELECT canonical, category FROM term ORDER BY category, canonical",
  );
  const grouped = new Map<string, string[]>();
  for (const row of res.rows) {
    const bucket = grouped.get(row.category) ?? [];
    bucket.push(row.canonical);
    grouped.set(row.category, bucket);
  }
  return [...grouped.entries()].map(([cat, terms]) => `${cat}: ${terms.join(", ")}`).join("\n");
}

let _vocabBlock: string | null = null;

async function getVocabBlock(): Promise<string> {
  if (!_vocabBlock) _vocabBlock = await buildVocabBlock();
  return _vocabBlock;
}

const SYSTEM_PROMPT = `\
You are a music metadata tagger. Assign canonical music taxonomy tags to a song.
Return a JSON object with a single key "tags" whose value is an array of canonical tag strings.
Example: {"tags": ["hip-hop", "melancholy", "trap"]}
Every tag MUST appear verbatim in the vocabulary listing. Include at most 5 tags.
If no tags apply, return: {"tags": []}`;

async function extractTagsWithLlm(
  song: SongRow,
  unresolvedKeywords: string[],
  openaiApiKey: string,
): Promise<string[]> {
  const vocabBlock = await getVocabBlock();
  const unresolvedLine =
    unresolvedKeywords.length > 0
      ? `Unresolved keywords (not in vocabulary): ${unresolvedKeywords.join(", ")}`
      : "All keywords resolved deterministically.";

  const userMessage =
    `=== Vocabulary ===\n${vocabBlock}\n\n` +
    `=== Song ===\n` +
    `Title: ${song.song_title || "(untitled)"}\n` +
    `Keyword Styles: ${song.keyword_styles || "(none)"}\n` +
    `Style Description: ${song.style_description || "(none)"}\n` +
    `${unresolvedLine}\n\n` +
    `Return a JSON array of up to 5 canonical tags from the vocabulary.`;

  const body = JSON.stringify({
    model: "gpt-4o-mini",
    messages: [
      { role: "developer", content: SYSTEM_PROMPT },
      { role: "user", content: userMessage },
    ],
    max_completion_tokens: 200,
    response_format: { type: "json_object" },
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

  try {
    const resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openaiApiKey}`,
      },
      body,
      signal: controller.signal,
    });

    if (!resp.ok) {
      throw new Error(`OpenAI API error: ${resp.status} ${resp.statusText}`);
    }

    const data = (await resp.json()) as {
      choices: Array<{ message: { content: string | null } }>;
    };
    const raw = data.choices[0]?.message?.content;
    if (!raw) return [];

    return parseTagsFromLlmResponse(raw);
  } finally {
    clearTimeout(timeoutId);
  }
}

function parseTagsFromLlmResponse(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw.trim());
    let arr: unknown;
    if (Array.isArray(parsed)) {
      arr = parsed;
    } else if (parsed && typeof parsed === "object" && "tags" in parsed) {
      arr = (parsed as { tags: unknown }).tags;
    } else {
      const values = Object.values(parsed as object);
      arr = values.find((v) => Array.isArray(v)) ?? [];
    }
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
      .map((t) => t.trim().toLowerCase());
  } catch {
    return [];
  }
}

// ── Per-song processor ─────────────────────────────────────────────────────

/**
 * Index one song: resolve tags deterministically, call the LLM if needed
 * (with retry on rate-limit errors), write the result.
 *
 * All errors are caught internally — a failure for one song never aborts
 * the concurrent batch.
 */
async function processSong(song: SongRow, openaiApiKey: string, stats: Stats): Promise<void> {
  const rawKeywords = song.keyword_styles
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);

  const { resolved: deterministicTags, unresolved: unresolvedKeywords } =
    resolveKeywords(rawKeywords);

  const needsLlm =
    openaiApiKey &&
    (unresolvedKeywords.length > 0 ||
      (song.style_description && song.style_description.trim().length > 20));

  let llmTags: string[] = [];
  let usedLlm = false;

  if (needsLlm) {
    stats.llmCalls++;
    try {
      llmTags = await withRetry(
        () => extractTagsWithLlm(song, unresolvedKeywords, openaiApiKey),
        `song ${song.id}`,
      );
      usedLlm = true;
    } catch (err) {
      stats.llmFailures++;
      console.error(
        `  song ${song.id}: LLM failed (${err instanceof Error ? err.message : String(err)}) — using deterministic tags only`,
      );
    }
  }

  const allTags = [...new Set([...deterministicTags, ...llmTags])].slice(0, MAX_TAGS);
  const tagPromptVersion = usedLlm ? TAG_EXTRACTION_PROMPT_VERSION : 0;

  if (DRY_RUN) {
    stats.dryRunSeenIds.add(song.id);
    console.log(`  [DRY RUN] song ${song.id} "${song.song_title}" → tags: [${allTags.join(", ")}]`);
  } else {
    await pool.query(
      `UPDATE saved_songs
          SET search_tags        = $1,
              last_indexed_at    = NOW(),
              indexer_version    = $2,
              tag_prompt_version = $3
        WHERE id = $4`,
      [allTags.length > 0 ? allTags : null, INDEXER_VERSION, tagPromptVersion, song.id],
    );
    console.log(
      `  song ${song.id} "${song.song_title}" → [${allTags.join(", ")}]${usedLlm ? " (LLM)" : ""}`,
    );
  }

  stats.processed++;
}

// ── Main backfill loop ──────────────────────────────────────────────────────

async function main(): Promise<void> {
  const openaiApiKey = process.env.OPENAI_API_KEY ?? "";

  console.log(
    `=== Stage-4 Tag Backfill (batch=${BATCH_SIZE}, concurrency=${CONCURRENCY}, dry_run=${DRY_RUN}) ===`,
  );
  if (!openaiApiKey) {
    console.warn("WARNING: OPENAI_API_KEY not set — LLM enrichment will be skipped");
  }

  // Pre-load vocabulary (shared across all concurrent tasks)
  await getLookup();
  await getVocabBlock();

  const stats: Stats = {
    processed: 0,
    llmCalls: 0,
    llmFailures: 0,
    dryRunSeenIds: new Set<number>(),
  };

  let batchNum = 0;

  while (true) {
    batchNum++;

    // Fetch the next batch of stale songs.
    // In DRY_RUN mode, exclude already-seen IDs so the loop terminates.
    const excludeClause =
      DRY_RUN && stats.dryRunSeenIds.size > 0
        ? `AND id NOT IN (${[...stats.dryRunSeenIds].join(",")})`
        : "";

    const res = await pool.query<SongRow>(
      `SELECT id, song_title, keyword_styles, style_description
         FROM saved_songs
        WHERE is_deleted = false
          AND last_indexed_at IS NULL
          ${excludeClause}
        ORDER BY id
        LIMIT $1`,
      [BATCH_SIZE],
    );

    if (res.rowCount === 0) {
      console.log(`Batch ${batchNum}: no more stale songs — done.`);
      break;
    }

    console.log(
      `Batch ${batchNum}: processing ${res.rowCount} songs (concurrency=${CONCURRENCY})…`,
    );

    // Process songs in concurrent chunks of CONCURRENCY.
    // Promise.allSettled ensures one failing song never aborts the chunk.
    for (let i = 0; i < res.rows.length; i += CONCURRENCY) {
      const chunk = res.rows.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(
        chunk.map((song) => processSong(song, openaiApiKey, stats)),
      );
      // Log any unexpected errors that processSong itself didn't catch
      for (const result of results) {
        if (result.status === "rejected") {
          console.error(`  [unexpected] song processing error: ${String(result.reason)}`);
        }
      }
    }
  }

  console.log("\n=== Backfill Summary ===");
  console.log(`  Songs processed : ${stats.processed}`);
  console.log(`  LLM calls       : ${stats.llmCalls}`);
  console.log(`  LLM failures    : ${stats.llmFailures}`);
  if (DRY_RUN) console.log("  (DRY RUN — no rows were updated)");

  await pool.end();
}

main().catch((err: unknown) => {
  console.error("FATAL:", err);
  process.exit(1);
});
