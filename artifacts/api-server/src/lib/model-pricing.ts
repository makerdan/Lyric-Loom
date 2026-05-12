/**
 * Per-model pricing table for computing dollar costs from token counts.
 *
 * Prices are in USD per 1,000,000 tokens (per-million, the industry standard).
 * Sources: published provider pricing pages (see per-section "Source:" comments).
 *
 * Models that appear in `indexer_cost_log` today:
 *   - gpt-4o-mini          (tag extraction LLM)
 *   - text-embedding-3-small (lyric + style embeddings)
 *   - kimi-k2.5            (Moonshot — server-managed platform key)
 *   - Poe-proxied models   (Claude-Opus-4.7, GPT-5.4, Gemini-3.1-Pro, etc.)
 *
 * Poe pricing note: Poe charges per compute unit that maps to the underlying
 * model's token cost. The figures below reflect the effective per-token rate
 * based on Poe's published model page.
 *
 * ── Staleness guard ────────────────────────────────────────────────────────
 * PRICING_LAST_VERIFIED records when these rates were last manually checked.
 * A CI test in model-pricing.test.ts fails when this date is more than
 * PRICING_STALENESS_DAYS old, prompting a fresh review of all provider pages:
 *
 *   Poe:      poe.com/api_pricing
 *   Moonshot: platform.moonshot.cn/docs/pricing
 *   OpenAI:   platform.openai.com/docs/pricing
 *   Anthropic: anthropic.com/pricing
 *   Google:   ai.google.dev/pricing
 *   xAI:      x.ai/api/pricing
 *   Mistral:  mistral.ai/technology/#pricing
 *   DeepSeek: platform.deepseek.com/api-docs/pricing
 *   Groq:     groq.com/pricing
 *   OpenRouter: openrouter.ai/models
 *
 * When you update any price, bump PRICING_LAST_VERIFIED to today's date.
 */

/** ISO date (YYYY-MM-DD) when ALL provider pricing pages were last verified. */
export const PRICING_LAST_VERIFIED = "2026-05-12";

/** CI tests fail when PRICING_LAST_VERIFIED is older than this many days. */
export const PRICING_STALENESS_DAYS = 90;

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

  // ── Anthropic Claude (direct BYOK) ───────────────────────────────────
  // Source: anthropic.com/pricing (May 2026)
  "claude-opus-4": { inputPer1M: 15.0, outputPer1M: 75.0 },
  "claude-opus-4-5": { inputPer1M: 15.0, outputPer1M: 75.0 },
  "claude-sonnet-4-5": { inputPer1M: 3.0, outputPer1M: 15.0 },
  "claude-haiku-4-5": { inputPer1M: 0.8, outputPer1M: 4.0 },

  // ── Google Gemini (BYOK) ─────────────────────────────────────────────
  // Source: ai.google.dev/pricing (May 2026)
  "gemini-2.5-pro": { inputPer1M: 1.25, outputPer1M: 10.0 },
  "gemini-2.5-flash": { inputPer1M: 0.075, outputPer1M: 0.3 },
  "gemini-2.0-flash": { inputPer1M: 0.1, outputPer1M: 0.4 },

  // ── Moonshot Kimi (platform key + BYOK) ─────────────────────────────
  // Source: platform.moonshot.cn/docs/pricing (May 2026)
  "kimi-k2.5": { inputPer1M: 0.14, outputPer1M: 0.56 },
  "kimi-k2.6": { inputPer1M: 0.14, outputPer1M: 0.56 },

  // ── Poe-proxied models (server platform key) ─────────────────────────
  // Source: poe.com/api_pricing (May 2026). Costs reflect per-token rates
  // derived from Poe's compute-unit pricing for each listed bot.
  "Claude-Opus-4.7": { inputPer1M: 15.0, outputPer1M: 75.0 },
  "Claude-Opus-4.6": { inputPer1M: 15.0, outputPer1M: 75.0 },
  "Claude-Haiku-4.5": { inputPer1M: 0.8, outputPer1M: 4.0 },
  "GPT-5.5-Pro": { inputPer1M: 15.0, outputPer1M: 60.0 },
  "GPT-5.4": { inputPer1M: 10.0, outputPer1M: 40.0 },
  "GPT-5.4-Mini": { inputPer1M: 2.0, outputPer1M: 8.0 },
  "Gemini-3.1-Pro": { inputPer1M: 1.25, outputPer1M: 10.0 },
  "Gemma-4-31B": { inputPer1M: 0.1, outputPer1M: 0.4 },
  "Kimi-K2.5": { inputPer1M: 0.14, outputPer1M: 0.56 },
  "MiMo-V2-Omni": { inputPer1M: 0.1, outputPer1M: 0.4 },
  "Qwen3.5-Flash": { inputPer1M: 0.05, outputPer1M: 0.2 },

  // ── xAI Grok (BYOK) ─────────────────────────────────────────────────
  // Source: x.ai/api/pricing (May 2026)
  "grok-4": { inputPer1M: 3.0, outputPer1M: 15.0 },

  // ── Mistral (BYOK) ───────────────────────────────────────────────────
  // Source: mistral.ai/technology/#pricing (May 2026)
  "mistral-large-latest": { inputPer1M: 2.0, outputPer1M: 6.0 },

  // ── DeepSeek (BYOK) ──────────────────────────────────────────────────
  // Source: platform.deepseek.com/api-docs/pricing (May 2026)
  "deepseek-chat": { inputPer1M: 0.27, outputPer1M: 1.1 },
  "deepseek-reasoner": { inputPer1M: 0.55, outputPer1M: 2.19 },

  // ── Groq (BYOK) ──────────────────────────────────────────────────────
  // Source: groq.com/pricing (May 2026)
  "llama-3.3-70b-versatile": { inputPer1M: 0.59, outputPer1M: 0.79 },

  // ── OpenRouter (BYOK) ────────────────────────────────────────────────
  // OpenRouter Auto routes dynamically; use a conservative blended rate.
  // Source: openrouter.ai/models (May 2026)
  "openrouter/auto": { inputPer1M: 1.0, outputPer1M: 3.0 },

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
