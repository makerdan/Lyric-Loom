/**
 * Per-model pricing table for computing dollar costs from token counts.
 *
 * Prices are in USD per 1,000,000 tokens (per-million, the industry standard).
 * Source: published OpenAI / Anthropic / Google pricing pages (May 2026).
 *
 * Models that appear in `indexer_cost_log` today:
 *   - gpt-4o-mini          (tag extraction LLM)
 *   - text-embedding-3-small (lyric + style embeddings)
 *
 * Additional models are included so the table is correct if the indexer
 * model is ever changed, or if BYOK chat calls are added to the log later.
 */

export interface ModelPricing {
  inputPer1M: number;
  outputPer1M: number;
}

export const MODEL_PRICING: Readonly<Record<string, ModelPricing>> = {
  // ── OpenAI GPT-4o family ─────────────────────────────────────────────
  "gpt-4o": { inputPer1M: 2.5, outputPer1M: 10.0 },
  "gpt-4o-2024-11-20": { inputPer1M: 2.5, outputPer1M: 10.0 },
  "gpt-4o-mini": { inputPer1M: 0.15, outputPer1M: 0.6 },
  "gpt-4o-mini-2024-07-18": { inputPer1M: 0.15, outputPer1M: 0.6 },

  // ── OpenAI GPT-4.1 family ────────────────────────────────────────────
  "gpt-4.1": { inputPer1M: 2.0, outputPer1M: 8.0 },
  "gpt-4.1-mini": { inputPer1M: 0.4, outputPer1M: 1.6 },
  "gpt-4.1-nano": { inputPer1M: 0.1, outputPer1M: 0.4 },

  // ── OpenAI o-series reasoning models ────────────────────────────────
  o3: { inputPer1M: 10.0, outputPer1M: 40.0 },
  "o3-mini": { inputPer1M: 1.1, outputPer1M: 4.4 },
  "o4-mini": { inputPer1M: 1.1, outputPer1M: 4.4 },

  // ── OpenAI embeddings ────────────────────────────────────────────────
  "text-embedding-3-small": { inputPer1M: 0.02, outputPer1M: 0 },
  "text-embedding-3-large": { inputPer1M: 0.13, outputPer1M: 0 },
  "text-embedding-ada-002": { inputPer1M: 0.1, outputPer1M: 0 },

  // ── Anthropic Claude ─────────────────────────────────────────────────
  "claude-opus-4": { inputPer1M: 15.0, outputPer1M: 75.0 },
  "claude-opus-4-5": { inputPer1M: 15.0, outputPer1M: 75.0 },
  "claude-sonnet-4-5": { inputPer1M: 3.0, outputPer1M: 15.0 },
  "claude-haiku-4-5": { inputPer1M: 0.8, outputPer1M: 4.0 },

  // ── Google Gemini ────────────────────────────────────────────────────
  "gemini-2.5-pro": { inputPer1M: 1.25, outputPer1M: 10.0 },
  "gemini-2.0-flash": { inputPer1M: 0.1, outputPer1M: 0.4 },

  // ── Legacy OpenAI models (still appear in older cost logs) ───────────
  "gpt-4-turbo": { inputPer1M: 10.0, outputPer1M: 30.0 },
  "gpt-4-turbo-preview": { inputPer1M: 10.0, outputPer1M: 30.0 },
  "gpt-3.5-turbo": { inputPer1M: 0.5, outputPer1M: 1.5 },
};

/**
 * Compute the estimated cost in USD for a single API call.
 *
 * Returns `null` when the model is not in the pricing table so callers
 * can surface an explicit "unknown model" signal rather than silently
 * returning $0.
 */
export function computeCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number | null {
  const pricing = MODEL_PRICING[model];
  if (!pricing) return null;
  return (inputTokens * pricing.inputPer1M + outputTokens * pricing.outputPer1M) / 1_000_000;
}
