/**
 * Shared model catalog. Every model the UI can pick lives here, with rich
 * per-model metadata (provider, vision support, BYOK requirement, display
 * label). `ALLOWED_MODELS`, `KIMI_MODELS`, `POE_MODELS`, and `VISION_MODELS`
 * are derived from the catalog so adding a new model is a one-line change.
 *
 * Provider IDs match `BYOK_PROVIDER_BASE_URLS` in
 * `@workspace/integrations-openai-ai-server` so the resolver can reuse the
 * same string everywhere.
 */
export type ModelProvider =
  | "openai"
  | "anthropic"
  | "google"
  | "xai"
  | "mistral"
  | "deepseek"
  | "groq"
  | "openrouter"
  | "moonshot"
  | "poe";

export interface ModelEntry {
  /** Canonical model ID sent to the provider's API. */
  id: string;
  /** Provider that hosts the model (also the BYOK key namespace). */
  provider: ModelProvider;
  /** Human-readable label for picker UIs. */
  displayName: string;
  /** True if the model accepts image inputs. */
  vision?: boolean;
  /**
   * If true, the model can ONLY be used when the calling user has a validated
   * BYOK key for `provider`. The server has no fallback credential.
   */
  requiresBYOK?: boolean;
}

export const MODEL_CATALOG: readonly ModelEntry[] = [
  // OpenAI — server has its own integration key as a fallback for everyone.
  { id: "gpt-4o", provider: "openai", displayName: "GPT-4o", vision: true },
  { id: "gpt-4o-mini", provider: "openai", displayName: "GPT-4o Mini", vision: true },
  { id: "gpt-4.1", provider: "openai", displayName: "GPT-4.1", vision: true },
  { id: "gpt-4.1-mini", provider: "openai", displayName: "GPT-4.1 Mini", vision: true },
  { id: "gpt-4.1-nano", provider: "openai", displayName: "GPT-4.1 Nano", vision: true },
  { id: "o3", provider: "openai", displayName: "o3", vision: true },
  { id: "o3-mini", provider: "openai", displayName: "o3 Mini" },
  { id: "o4-mini", provider: "openai", displayName: "o4 Mini", vision: true },

  // Moonshot — server may have a Moonshot key; falls back to BYOK if not.
  { id: "kimi-k2.5", provider: "moonshot", displayName: "Kimi K2.5" },
  {
    id: "kimi-k2.6",
    provider: "moonshot",
    displayName: "Kimi K2.6 (BYOK)",
    requiresBYOK: true,
  },

  // Poe — server has a Poe gateway key that exposes Claude/GPT-5/Gemini etc.
  { id: "Claude-Opus-4.7", provider: "poe", displayName: "Claude Opus 4.7" },
  { id: "Claude-Opus-4.6", provider: "poe", displayName: "Claude Opus 4.6" },
  { id: "Claude-Haiku-4.5", provider: "poe", displayName: "Claude Haiku 4.5" },
  { id: "GPT-5.5-Pro", provider: "poe", displayName: "GPT-5.5 Pro" },
  { id: "GPT-5.4", provider: "poe", displayName: "GPT-5.4" },
  { id: "GPT-5.4-Mini", provider: "poe", displayName: "GPT-5.4 Mini" },
  { id: "Gemini-3.1-Pro", provider: "poe", displayName: "Gemini 3.1 Pro" },
  { id: "Gemma-4-31B", provider: "poe", displayName: "Gemma 4 31B" },
  { id: "Kimi-K2.5", provider: "poe", displayName: "Kimi K2.5 (Poe)" },
  { id: "MiMo-V2-Omni", provider: "poe", displayName: "MiMo V2 Omni" },
  { id: "Qwen3.5-Flash", provider: "poe", displayName: "Qwen 3.5 Flash" },

  // Anthropic direct — BYOK only (we don't ship a server-managed Anthropic key).
  {
    id: "claude-sonnet-4-5",
    provider: "anthropic",
    displayName: "Claude Sonnet 4.5 (BYOK)",
    vision: true,
    requiresBYOK: true,
  },
  {
    id: "claude-opus-4",
    provider: "anthropic",
    displayName: "Claude Opus 4 (BYOK)",
    vision: true,
    requiresBYOK: true,
  },

  // Google Gemini — BYOK only.
  {
    id: "gemini-2.5-pro",
    provider: "google",
    displayName: "Gemini 2.5 Pro (BYOK)",
    vision: true,
    requiresBYOK: true,
  },
  {
    id: "gemini-2.5-flash",
    provider: "google",
    displayName: "Gemini 2.5 Flash (BYOK)",
    vision: true,
    requiresBYOK: true,
  },

  // xAI Grok — BYOK only.
  {
    id: "grok-4",
    provider: "xai",
    displayName: "Grok 4 (BYOK)",
    requiresBYOK: true,
  },

  // Mistral — BYOK only.
  {
    id: "mistral-large-latest",
    provider: "mistral",
    displayName: "Mistral Large (BYOK)",
    requiresBYOK: true,
  },

  // DeepSeek — BYOK only.
  {
    id: "deepseek-chat",
    provider: "deepseek",
    displayName: "DeepSeek V3 (BYOK)",
    requiresBYOK: true,
  },
  {
    id: "deepseek-reasoner",
    provider: "deepseek",
    displayName: "DeepSeek R1 (BYOK)",
    requiresBYOK: true,
  },

  // Groq — BYOK only.
  {
    id: "llama-3.3-70b-versatile",
    provider: "groq",
    displayName: "Llama 3.3 70B on Groq (BYOK)",
    requiresBYOK: true,
  },

  // OpenRouter — BYOK only (umbrella router across many providers).
  {
    id: "openrouter/auto",
    provider: "openrouter",
    displayName: "OpenRouter Auto (BYOK)",
    requiresBYOK: true,
  },
];

/**
 * Maps each non-OpenAI provider to the group heading shown in the model picker.
 * Exported so the codegen script and the runtime model-selector both read from
 * the same object and can never drift apart.
 */
export const PROVIDER_LABEL: Readonly<Record<ModelProvider, string>> = {
  openai: "OpenAI",
  moonshot: "Moonshot",
  poe: "Poe",
  anthropic: "Anthropic",
  google: "Google Gemini",
  xai: "xAI",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  groq: "Groq",
  openrouter: "OpenRouter",
};

/**
 * Maps each OpenAI model ID to the sub-group label used in the model picker.
 * Exported so the codegen script and the runtime group-builder both read from
 * the same object and can never drift apart.
 */
export const OPENAI_SUB_GROUP: Readonly<Record<string, string>> = {
  "o4-mini": "OpenAI \u2014 Reasoning",
  o3: "OpenAI \u2014 Reasoning",
  "o3-mini": "OpenAI \u2014 Reasoning",
  "gpt-4.1": "OpenAI \u2014 GPT-4.1",
  "gpt-4.1-mini": "OpenAI \u2014 GPT-4.1",
  "gpt-4.1-nano": "OpenAI \u2014 GPT-4.1",
  "gpt-4o": "OpenAI \u2014 GPT-4o",
  "gpt-4o-mini": "OpenAI \u2014 GPT-4o",
};

/** Indexed lookup: model ID → catalog entry. */
export const MODEL_INDEX: ReadonlyMap<string, ModelEntry> = new Map(
  MODEL_CATALOG.map((m) => [m.id, m]),
);

/** Cast helper so the `as const` narrowing of the `enum` schema in @workspace/api-zod still works. */
export const ALLOWED_MODELS = MODEL_CATALOG.map((m) => m.id) as unknown as readonly [
  string,
  ...string[],
];

export const KIMI_MODELS: ReadonlySet<string> = new Set(
  MODEL_CATALOG.filter((m) => m.provider === "moonshot").map((m) => m.id),
);

export const POE_MODELS: ReadonlySet<string> = new Set(
  MODEL_CATALOG.filter((m) => m.provider === "poe").map((m) => m.id),
);

export const VISION_MODELS: ReadonlySet<string> = new Set(
  MODEL_CATALOG.filter((m) => m.vision === true).map((m) => m.id),
);

export type AllowedModel = (typeof ALLOWED_MODELS)[number];

export function getModelEntry(id: string): ModelEntry | undefined {
  return MODEL_INDEX.get(id);
}

export function modelRequiresBYOK(id: string): boolean {
  return MODEL_INDEX.get(id)?.requiresBYOK === true;
}

export function modelProvider(id: string): ModelProvider | undefined {
  return MODEL_INDEX.get(id)?.provider;
}

export * from "./billing";
