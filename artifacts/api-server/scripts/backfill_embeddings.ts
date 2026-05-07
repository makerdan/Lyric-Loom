/**
 * Stage-5 Embedding Backfill Script
 *
 * Generates lyric and style embeddings for all songs where
 * `lyric_embedding IS NULL` (never embedded) or
 * `embedding_version < EMBEDDING_VERSION` (version bumped).
 *
 * Idempotent: re-running after a partial failure is safe.
 * Hash-gated: if the corpus hasn't changed since the last embed run, the API
 * call is skipped even if embedding_version is stale (avoids needless spend).
 *
 * Usage:
 *   DATABASE_URL=<url> OPENAI_API_KEY=<key> npx tsx artifacts/api-server/scripts/backfill_embeddings.ts
 *
 * Environment variables:
 *   DATABASE_URL     — required, Postgres connection string
 *   OPENAI_API_KEY   — required for embedding calls
 *   BATCH_SIZE       — default 50; override for testing (e.g. BATCH_SIZE=5)
 *   DRY_RUN          — if "1" or "true", estimates cost but writes nothing
 *   COST_ONLY        — if "1" or "true", prints cost estimate and exits (no embed calls)
 *
 * IMPORTANT: review the printed cost estimate before answering "y" to proceed.
 * Do NOT run against production without a reviewed and approved cost estimate.
 */

import pg from "pg";
import * as readline from "node:readline";
import { createHash } from "node:crypto";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("ERROR: DATABASE_URL is not set");
  process.exit(1);
}

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const DRY_RUN = process.env.DRY_RUN === "1" || process.env.DRY_RUN?.toLowerCase() === "true";
const COST_ONLY = process.env.COST_ONLY === "1" || process.env.COST_ONLY?.toLowerCase() === "true";
const BATCH_SIZE = parseInt(process.env.BATCH_SIZE ?? "50", 10);

const EMBEDDING_VERSION = 1;
const EMBEDDING_MODEL = "text-embedding-3-small";
const EMBEDDING_DIMS = 1536;
const EMBEDDING_TIMEOUT_MS = 20_000;

// text-embedding-3-small pricing (as of 2025): $0.020 per 1M tokens
const PRICE_PER_MILLION_TOKENS = 0.02;
// Average tokens per song: ~300 for lyrics + ~100 for style = ~400 per song × 2 corpora
const AVG_TOKENS_PER_CORPUS = 400;

const pool = new pg.Pool({ connectionString: DATABASE_URL });

interface SongRow {
  id: number;
  song_title: string;
  lyrics: string;
  keyword_styles: string;
  style_description: string;
  indexed_lyric_hash: string | null;
  indexed_style_hash: string | null;
  embedding_version: number | null;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function buildLyricCorpus(song: SongRow): string {
  return `${song.song_title}\n\n${song.lyrics}`.trim();
}

function buildStyleCorpus(song: SongRow): string {
  return `${song.keyword_styles}\n\n${song.style_description}`.trim();
}

function computeHash(text: string): string {
  return createHash("md5").update(text, "utf8").digest("hex");
}

async function callEmbeddings(
  inputs: string[],
  apiKey: string,
): Promise<{ embeddings: number[][]; promptTokens: number }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), EMBEDDING_TIMEOUT_MS);

  try {
    const resp = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: inputs,
        encoding_format: "float",
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      const body = await resp.text();
      throw new Error(`OpenAI API error ${resp.status}: ${body}`);
    }

    const data = (await resp.json()) as {
      data: Array<{ index: number; embedding: number[] }>;
      usage: { prompt_tokens: number; total_tokens: number };
    };

    const embeddings = data.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);

    return { embeddings, promptTokens: data.usage.prompt_tokens };
  } finally {
    clearTimeout(timeout);
  }
}

async function logCost(opts: {
  songId: number;
  callType: "lyric_embedding" | "style_embedding";
  inputTokens: number;
}): Promise<void> {
  await pool.query(
    `INSERT INTO indexer_cost_log
       (song_id, call_type, provider, model, input_tokens, output_tokens, billed_to)
     VALUES ($1, $2, 'openai', $3, $4, 0, 'platform')`,
    [opts.songId, opts.callType, EMBEDDING_MODEL, opts.inputTokens],
  );
}

function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

// ── Cost estimation ────────────────────────────────────────────────────────

async function estimateCost(): Promise<{
  totalSongs: number;
  needsLyric: number;
  needsStyle: number;
  totalCorpora: number;
  estimatedTokens: number;
  estimatedCostUsd: number;
}> {
  const countRes = await pool.query<{
    total_songs: string;
    needs_lyric: string;
    needs_style: string;
  }>(
    `
    SELECT
      count(*)                                                           AS total_songs,
      count(*) FILTER (WHERE lyric_embedding IS NULL
                          OR embedding_version IS NULL
                          OR embedding_version < $1)                     AS needs_lyric,
      count(*) FILTER (WHERE style_embedding IS NULL
                          OR embedding_version IS NULL
                          OR embedding_version < $1)                     AS needs_style
    FROM saved_songs
    WHERE is_deleted = false
  `,
    [EMBEDDING_VERSION],
  );

  const row = countRes.rows[0]!;
  const totalSongs = parseInt(row.total_songs, 10);
  const needsLyric = parseInt(row.needs_lyric, 10);
  const needsStyle = parseInt(row.needs_style, 10);
  const totalCorpora = needsLyric + needsStyle;

  // Compute actual average token count from existing lyrics
  const sampleRes = await pool.query<{ avg_words: string }>(`
    SELECT avg(
      array_length(
        string_to_array(trim(coalesce(lyrics, '')), ' '),
        1
      )
    ) AS avg_words
    FROM saved_songs
    WHERE is_deleted = false
      AND lyrics IS NOT NULL
      AND lyrics <> ''
    LIMIT 1000
  `);

  const avgWords = parseFloat(sampleRes.rows[0]?.avg_words ?? "200");
  // ~1.3 tokens per word for English lyrics
  const avgTokensPerLyricCorpus = Math.ceil(avgWords * 1.3) + 50; // +50 for title
  const avgTokensPerStyleCorpus = AVG_TOKENS_PER_CORPUS / 2;

  const estimatedTokens =
    needsLyric * avgTokensPerLyricCorpus + needsStyle * avgTokensPerStyleCorpus;
  const estimatedCostUsd = (estimatedTokens / 1_000_000) * PRICE_PER_MILLION_TOKENS;

  return {
    totalSongs,
    needsLyric,
    needsStyle,
    totalCorpora,
    estimatedTokens,
    estimatedCostUsd,
  };
}

// ── Main backfill loop ─────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log(`\n=== Stage-5 Embedding Backfill ===`);
  console.log(`  model        : ${EMBEDDING_MODEL} (${EMBEDDING_DIMS}-d)`);
  console.log(`  batch_size   : ${BATCH_SIZE}`);
  console.log(`  dry_run      : ${DRY_RUN}`);
  console.log(`  cost_only    : ${COST_ONLY}\n`);

  // ── Cost estimate (always shown before running) ──────────────────────
  console.log("Computing cost estimate…");
  const estimate = await estimateCost();

  console.log(`\n--- Cost Estimate ---`);
  console.log(`  Total non-deleted songs : ${estimate.totalSongs}`);
  console.log(`  Songs needing lyric emb : ${estimate.needsLyric}`);
  console.log(`  Songs needing style emb : ${estimate.needsStyle}`);
  console.log(`  Total API inputs        : ${estimate.totalCorpora}`);
  console.log(`  Est. tokens             : ~${estimate.estimatedTokens.toLocaleString()}`);
  console.log(`  Est. cost (${EMBEDDING_MODEL}): ~$${estimate.estimatedCostUsd.toFixed(4)} USD`);
  console.log(
    `  (pricing: $${PRICE_PER_MILLION_TOKENS}/1M tokens — verify current pricing before production)\n`,
  );

  if (COST_ONLY) {
    console.log("COST_ONLY=true — exiting without embedding.");
    await pool.end();
    return;
  }

  if (!OPENAI_API_KEY) {
    console.error("ERROR: OPENAI_API_KEY is not set — cannot run embedding calls.");
    await pool.end();
    process.exit(1);
  }

  if (!DRY_RUN && estimate.totalCorpora > 0) {
    const answer = await prompt(`Proceed with embedding ${estimate.totalCorpora} corpora? (y/N) `);
    if (answer.trim().toLowerCase() !== "y") {
      console.log("Aborted.");
      await pool.end();
      return;
    }
  }

  if (estimate.totalCorpora === 0) {
    console.log("Nothing to embed — all songs are up to date.");
    await pool.end();
    return;
  }

  // ── Backfill loop ─────────────────────────────────────────────────────
  let totalProcessed = 0;
  let totalLyricEmbeds = 0;
  let totalStyleEmbeds = 0;
  let totalTokens = 0;
  let totalApiCalls = 0;
  let totalFailures = 0;
  let batchNum = 0;

  const dryRunSeenIds = new Set<number>();

  while (true) {
    batchNum++;

    const excludeClause =
      DRY_RUN && dryRunSeenIds.size > 0 ? `AND id NOT IN (${[...dryRunSeenIds].join(",")})` : "";

    const res = await pool.query<SongRow>(
      `SELECT id, song_title, lyrics, keyword_styles, style_description,
              indexed_lyric_hash, indexed_style_hash, embedding_version
         FROM saved_songs
        WHERE is_deleted = false
          AND (
            lyric_embedding IS NULL
            OR style_embedding IS NULL
            OR embedding_version IS NULL
            OR embedding_version < $1
          )
          ${excludeClause}
        ORDER BY id
        LIMIT $2`,
      [EMBEDDING_VERSION, BATCH_SIZE],
    );

    if (res.rowCount === 0) {
      console.log(`\nBatch ${batchNum}: no more songs to embed — done.`);
      break;
    }

    console.log(`\nBatch ${batchNum}: processing ${res.rowCount} songs…`);

    // Collect all corpora that need (re-)embedding in this batch
    const lyricEntries: Array<{ song: SongRow; corpus: string; hash: string }> = [];
    const styleEntries: Array<{ song: SongRow; corpus: string; hash: string }> = [];

    for (const song of res.rows) {
      const lyricCorpus = buildLyricCorpus(song);
      const styleCorpus = buildStyleCorpus(song);
      const lyricHash = computeHash(lyricCorpus);
      const styleHash = computeHash(styleCorpus);

      const storedVersion = song.embedding_version ?? -1;

      const lyricChanged =
        song.indexed_lyric_hash !== lyricHash || storedVersion < EMBEDDING_VERSION;
      const styleChanged =
        song.indexed_style_hash !== styleHash || storedVersion < EMBEDDING_VERSION;

      if (lyricChanged) lyricEntries.push({ song, corpus: lyricCorpus, hash: lyricHash });
      if (styleChanged) styleEntries.push({ song, corpus: styleCorpus, hash: styleHash });

      if (DRY_RUN) dryRunSeenIds.add(song.id);
    }

    const batchInput = [...lyricEntries.map((e) => e.corpus), ...styleEntries.map((e) => e.corpus)];

    if (batchInput.length === 0) {
      console.log(`  All ${res.rowCount} songs in batch are hash-unchanged — skipping.`);
      totalProcessed += res.rowCount;
      continue;
    }

    if (DRY_RUN) {
      console.log(
        `  [DRY RUN] Would embed ${lyricEntries.length} lyric + ${styleEntries.length} style corpora.`,
      );
      for (const e of lyricEntries) {
        console.log(
          `    lyric  song ${e.song.id} "${e.song.song_title}" hash=${e.hash.slice(0, 8)}…`,
        );
      }
      for (const e of styleEntries) {
        console.log(
          `    style  song ${e.song.id} "${e.song.song_title}" hash=${e.hash.slice(0, 8)}…`,
        );
      }
      totalProcessed += res.rowCount;
      continue;
    }

    // ── Single batched API call for the entire batch ───────────────────
    let embeddings: number[][] = [];
    let promptTokens = 0;

    try {
      const result = await callEmbeddings(batchInput, OPENAI_API_KEY!);
      embeddings = result.embeddings;
      promptTokens = result.promptTokens;
      totalApiCalls++;
      totalTokens += promptTokens;
      console.log(
        `  API call: ${batchInput.length} inputs, ${promptTokens.toLocaleString()} tokens`,
      );
    } catch (err) {
      totalFailures++;
      console.error(
        `  ERROR: embedding API failed for batch ${batchNum}: ${err instanceof Error ? err.message : String(err)}`,
      );
      console.error(`  Skipping this batch and continuing.`);
      totalProcessed += res.rowCount;
      continue;
    }

    const tokensPerInput = Math.round(promptTokens / batchInput.length);

    // ── Write results per song ─────────────────────────────────────────
    const lyricEmbeddingMap = new Map<number, { embedding: number[]; hash: string }>();
    const styleEmbeddingMap = new Map<number, { embedding: number[]; hash: string }>();

    lyricEntries.forEach((entry, i) => {
      lyricEmbeddingMap.set(entry.song.id, { embedding: embeddings[i]!, hash: entry.hash });
    });
    styleEntries.forEach((entry, i) => {
      styleEmbeddingMap.set(entry.song.id, {
        embedding: embeddings[lyricEntries.length + i]!,
        hash: entry.hash,
      });
    });

    for (const song of res.rows) {
      const lyricResult = lyricEmbeddingMap.get(song.id);
      const styleResult = styleEmbeddingMap.get(song.id);

      if (!lyricResult && !styleResult) {
        console.log(`  song ${song.id} "${song.song_title}": no change — skipped`);
        totalProcessed++;
        continue;
      }

      const lyricVec = lyricResult ? `[${lyricResult.embedding.join(",")}]` : null;
      const styleVec = styleResult ? `[${styleResult.embedding.join(",")}]` : null;

      await pool.query(
        `UPDATE saved_songs
            SET lyric_embedding    = CASE WHEN $1::text IS NOT NULL
                                       THEN $1::text::vector ELSE lyric_embedding END,
                style_embedding    = CASE WHEN $2::text IS NOT NULL
                                       THEN $2::text::vector ELSE style_embedding END,
                embedding_model    = $3,
                embedding_version  = $4,
                indexed_lyric_hash = CASE WHEN $5::text IS NOT NULL
                                       THEN $5 ELSE indexed_lyric_hash END,
                indexed_style_hash = CASE WHEN $6::text IS NOT NULL
                                       THEN $6 ELSE indexed_style_hash END
          WHERE id = $7`,
        [
          lyricVec,
          styleVec,
          EMBEDDING_MODEL,
          EMBEDDING_VERSION,
          lyricResult?.hash ?? null,
          styleResult?.hash ?? null,
          song.id,
        ],
      );

      if (lyricResult) {
        await logCost({
          songId: song.id,
          callType: "lyric_embedding",
          inputTokens: tokensPerInput,
        });
        totalLyricEmbeds++;
      }
      if (styleResult) {
        await logCost({
          songId: song.id,
          callType: "style_embedding",
          inputTokens: tokensPerInput,
        });
        totalStyleEmbeds++;
      }

      console.log(
        `  song ${song.id} "${song.song_title}": ` +
          `lyric=${lyricResult ? "✓" : "skip"} style=${styleResult ? "✓" : "skip"}`,
      );
      totalProcessed++;
    }
  }

  // ── Summary ──────────────────────────────────────────────────────────────
  const actualCostUsd = (totalTokens / 1_000_000) * PRICE_PER_MILLION_TOKENS;

  console.log("\n=== Backfill Summary ===");
  console.log(`  Songs processed  : ${totalProcessed}`);
  console.log(`  Lyric embeds     : ${totalLyricEmbeds}`);
  console.log(`  Style embeds     : ${totalStyleEmbeds}`);
  console.log(`  API calls        : ${totalApiCalls}`);
  console.log(`  Total tokens     : ${totalTokens.toLocaleString()}`);
  console.log(`  Actual cost      : ~$${actualCostUsd.toFixed(4)} USD`);
  console.log(`  API failures     : ${totalFailures}`);
  if (DRY_RUN) console.log("  (DRY RUN — no rows were updated)");

  await pool.end();
}

main().catch((err: unknown) => {
  console.error("FATAL:", err);
  pool.end().finally(() => process.exit(1));
});
