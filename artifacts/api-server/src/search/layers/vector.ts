/**
 * Stage-6 Query Router — Vector Layer
 *
 * Runs two ANN sub-queries (lyric and style embeddings) and combines them as:
 *   combinedScore = lyricSim * 0.6 + styleSim * 0.4
 *
 * Results below `threshold` (default 0.65) are dropped.
 *
 * For more_like_this, the seed song's stored embeddings are used directly;
 * no query embedding API call is needed.
 *
 * `user_id = $1` is always the first predicate in every sub-query.
 *
 * Graceful degradation: if the embedding API call fails or times out, this
 * function returns an empty array rather than throwing. The caller (search
 * route) catches unavailability and skips this layer.
 */

import { pool } from "@workspace/db";
import { createEmbeddingClient } from "@workspace/integrations-openai-ai-server";
import { EMBEDDING_MODEL } from "../../indexer/index";

const embeddingClient = createEmbeddingClient();

export interface VectorRow {
  songId: number;
  /** Combined lyric+style cosine similarity score */
  vectorScore: number;
}

const EMBED_TIMEOUT_MS = 15_000;

/**
 * Embed a query text using the same model as the indexer.
 * Returns null if the call fails or times out.
 */
async function embedQuery(text: string): Promise<number[] | null> {
  if (!embeddingClient) return null;
  try {
    const resp = await Promise.race([
      embeddingClient.embeddings.create({
        model: EMBEDDING_MODEL,
        input: text,
        encoding_format: "float",
      }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error(`Embedding timed out after ${EMBED_TIMEOUT_MS}ms`)),
          EMBED_TIMEOUT_MS,
        ),
      ),
    ]);
    return resp.data[0]?.embedding ?? null;
  } catch {
    return null;
  }
}

export interface VectorLayerOptions {
  /**
   * Minimum combined similarity to include in results.
   * Default: 0.65.  Fallback retry uses 0.55.
   */
  threshold?: number;
  /**
   * Pre-computed seed embeddings for more_like_this queries.
   * When provided, no embedding API call is made.
   */
  seedEmbedding?: {
    lyric: number[];
    style: number[];
  };
}

/**
 * Run the vector layer.
 *
 * @param userId    Authenticated user — always the first WHERE predicate.
 * @param queryText Free-text residual to embed (ignored when seedEmbedding provided).
 * @param opts      Threshold and optional seed embeddings.
 */
export async function runVectorLayer(
  userId: string,
  queryText: string,
  opts: VectorLayerOptions = {},
): Promise<VectorRow[]> {
  const threshold = opts.threshold ?? 0.65;

  let queryEmbedding: number[];

  if (opts.seedEmbedding) {
    // more_like_this: use the seed's lyric embedding as the query vector.
    // (We run one ANN query per embedding space using the seed corpus vectors.)
    queryEmbedding = opts.seedEmbedding.lyric;
  } else {
    if (!queryText) return [];
    const emb = await embedQuery(queryText);
    if (!emb) return [];
    queryEmbedding = emb;
  }

  // Style query vector: use seed style embedding for MLT, else same as lyric
  const styleEmbedding: number[] = opts.seedEmbedding?.style ?? queryEmbedding;

  const lyricVec = `[${queryEmbedding.join(",")}]`;
  const styleVec = `[${styleEmbedding.join(",")}]`;

  // Two ANN sub-queries joined on song id.
  // lyricSim * 0.6 + styleSim * 0.4 — starting weights.
  const querySql = `
    WITH
      lyric_q AS (
        SELECT id,
               1 - (lyric_embedding <=> $2::vector) AS lyric_sim
          FROM saved_songs
         WHERE user_id    = $1
           AND is_deleted = false
           AND lyric_embedding IS NOT NULL
         ORDER BY lyric_embedding <=> $2::vector
         LIMIT 50
      ),
      style_q AS (
        SELECT id,
               1 - (style_embedding <=> $3::vector) AS style_sim
          FROM saved_songs
         WHERE user_id    = $1
           AND is_deleted = false
           AND style_embedding IS NOT NULL
         ORDER BY style_embedding <=> $3::vector
         LIMIT 50
      )
    SELECT
      COALESCE(l.id, s.id)                                           AS song_id,
      COALESCE(l.lyric_sim, 0) * 0.6 + COALESCE(s.style_sim, 0) * 0.4  AS vector_score
    FROM lyric_q l
    FULL OUTER JOIN style_q s ON s.id = l.id
    ORDER BY vector_score DESC
  `;

  const res = await pool.query<{ song_id: number; vector_score: number }>(querySql, [
    userId,
    lyricVec,
    styleVec,
  ]);

  return res.rows
    .filter((r) => r.vector_score >= threshold)
    .map((r) => ({
      songId: r.song_id,
      vectorScore: r.vector_score,
    }));
}
