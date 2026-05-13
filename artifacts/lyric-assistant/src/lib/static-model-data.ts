import { MODEL_INDEX } from "@workspace/shared-config";

export type StaticModel = { id: string; displayName: string };
export type ModelGroup = { key: string; label: string; models: StaticModel[] };

// codegen:start
const STATIC_GROUPS: ModelGroup[] = [
  {
    key: "openai-gpt-4o",
    label: "OpenAI — GPT-4o",
    models: [
      { id: "gpt-4o", displayName: "GPT-4o" },
      { id: "gpt-4o-mini", displayName: "GPT-4o Mini" },
    ],
  },
  {
    key: "openai-gpt-4-1",
    label: "OpenAI — GPT-4.1",
    models: [
      { id: "gpt-4.1", displayName: "GPT-4.1" },
      { id: "gpt-4.1-mini", displayName: "GPT-4.1 Mini" },
      { id: "gpt-4.1-nano", displayName: "GPT-4.1 Nano" },
    ],
  },
  {
    key: "openai-reasoning",
    label: "OpenAI — Reasoning",
    models: [
      { id: "o3", displayName: "o3" },
      { id: "o3-mini", displayName: "o3 Mini" },
      { id: "o4-mini", displayName: "o4 Mini" },
    ],
  },
  {
    key: "moonshot",
    label: "Moonshot",
    models: [
      { id: "kimi-k2.5", displayName: "Kimi K2.5" },
      { id: "kimi-k2.6", displayName: "Kimi K2.6 (BYOK)" },
    ],
  },
  {
    key: "poe",
    label: "Poe",
    models: [
      { id: "Claude-Opus-4.7", displayName: "Claude Opus 4.7" },
      { id: "Claude-Opus-4.6", displayName: "Claude Opus 4.6" },
      { id: "Claude-Haiku-4.5", displayName: "Claude Haiku 4.5" },
      { id: "GPT-5.5-Pro", displayName: "GPT-5.5 Pro" },
      { id: "GPT-5.4", displayName: "GPT-5.4" },
      { id: "GPT-5.4-Mini", displayName: "GPT-5.4 Mini" },
      { id: "Gemini-3.1-Pro", displayName: "Gemini 3.1 Pro" },
      { id: "Gemma-4-31B", displayName: "Gemma 4 31B" },
      { id: "Kimi-K2.5", displayName: "Kimi K2.5 (Poe)" },
      { id: "MiMo-V2-Omni", displayName: "MiMo V2 Omni" },
      { id: "Qwen3.5-Flash", displayName: "Qwen 3.5 Flash" },
    ],
  },
  {
    key: "anthropic",
    label: "Anthropic",
    models: [
      { id: "claude-sonnet-4-5", displayName: "Claude Sonnet 4.5 (BYOK)" },
      { id: "claude-opus-4", displayName: "Claude Opus 4 (BYOK)" },
    ],
  },
  {
    key: "google-gemini",
    label: "Google Gemini",
    models: [
      { id: "gemini-2.5-pro", displayName: "Gemini 2.5 Pro (BYOK)" },
      { id: "gemini-2.5-flash", displayName: "Gemini 2.5 Flash (BYOK)" },
    ],
  },
  {
    key: "xai",
    label: "xAI",
    models: [{ id: "grok-4", displayName: "Grok 4 (BYOK)" }],
  },
  {
    key: "mistral",
    label: "Mistral",
    models: [{ id: "mistral-large-latest", displayName: "Mistral Large (BYOK)" }],
  },
  {
    key: "deepseek",
    label: "DeepSeek",
    models: [
      { id: "deepseek-chat", displayName: "DeepSeek V3 (BYOK)" },
      { id: "deepseek-reasoner", displayName: "DeepSeek R1 (BYOK)" },
    ],
  },
  {
    key: "groq",
    label: "Groq",
    models: [{ id: "llama-3.3-70b-versatile", displayName: "Llama 3.3 70B on Groq (BYOK)" }],
  },
  {
    key: "openrouter",
    label: "OpenRouter",
    models: [{ id: "openrouter/auto", displayName: "OpenRouter Auto (BYOK)" }],
  },
];
// codegen:end

export { STATIC_GROUPS };

export const STATIC_DISPLAY_NAMES = new Map<string, string>(
  STATIC_GROUPS.flatMap((g) => g.models.map((m) => [m.id, m.displayName])),
);

/**
 * Maps a raw model id to its human-readable display name.
 * Prefers the canonical MODEL_INDEX (shared-config, covers all known models),
 * then falls back to STATIC_DISPLAY_NAMES, then returns the raw id.
 */
export function getModelDisplayName(id: string): string {
  return MODEL_INDEX.get(id)?.displayName ?? STATIC_DISPLAY_NAMES.get(id) ?? id;
}
