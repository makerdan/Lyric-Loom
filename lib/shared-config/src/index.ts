export const ALLOWED_MODELS = [
  "gpt-4o",
  "gpt-4o-mini",
  "gpt-4-turbo",
  "o1",
  "o1-mini",
  "o3-mini",
  "o4-mini",
  "kimi-k2.5",
  "Claude-Opus-4.7",
  "Claude-Opus-4.6",
  "Claude-Haiku-4.5",
  "GPT-5.5-Pro",
  "GPT-5.4",
  "GPT-5.4-Mini",
  "Gemini-3.1-Pro",
  "Gemma-4-31B",
  "Kimi-K2.5",
  "MiMo-V2-Omni",
  "Qwen3.5-Flash",
] as const;

export const KIMI_MODELS: ReadonlySet<string> = new Set(["kimi-k2.5"]);

export const VISION_MODELS: ReadonlySet<string> = new Set([
  "gpt-4o",
  "gpt-4o-mini",
  "gpt-4-turbo",
  "o1",
  "o4-mini",
]);

export const POE_MODELS: ReadonlySet<string> = new Set([
  "Claude-Opus-4.7",
  "Claude-Opus-4.6",
  "Claude-Haiku-4.5",
  "GPT-5.5-Pro",
  "GPT-5.4",
  "GPT-5.4-Mini",
  "Gemini-3.1-Pro",
  "Gemma-4-31B",
  "Kimi-K2.5",
  "MiMo-V2-Omni",
  "Qwen3.5-Flash",
]);

export type AllowedModel = (typeof ALLOWED_MODELS)[number];

export * from "./billing";
