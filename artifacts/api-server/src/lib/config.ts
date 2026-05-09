import { ALLOWED_MODELS } from "@workspace/shared-config";

export { ALLOWED_MODELS, type AllowedModel } from "@workspace/shared-config";

export const AI_MODEL: (typeof ALLOWED_MODELS)[number] = "kimi-k2.5";

export type TokenCapUsage = "chat" | "refine";

const MODEL_TOKEN_CAPS: Partial<Record<string, Record<TokenCapUsage, number>>> = {
  "gpt-4o": { chat: 8000, refine: 6000 },
  "gpt-4o-mini": { chat: 8000, refine: 6000 },
  "gpt-4.1": { chat: 8000, refine: 6000 },
  "gpt-4.1-mini": { chat: 8000, refine: 6000 },
  "gpt-4.1-nano": { chat: 8000, refine: 6000 },
  o3: { chat: 8000, refine: 6000 },
  "o3-mini": { chat: 8000, refine: 6000 },
  "o4-mini": { chat: 8000, refine: 6000 },
  "kimi-k2.5": { chat: 10000, refine: 8000 },
  "kimi-k2.6": { chat: 10000, refine: 8000 },
  "Claude-Opus-4.7": { chat: 10000, refine: 8000 },
  "Claude-Opus-4.6": { chat: 10000, refine: 8000 },
  "Claude-Haiku-4.5": { chat: 10000, refine: 8000 },
  "GPT-5.5-Pro": { chat: 10000, refine: 8000 },
  "GPT-5.4": { chat: 10000, refine: 8000 },
  "GPT-5.4-Mini": { chat: 10000, refine: 8000 },
  "Gemini-3.1-Pro": { chat: 10000, refine: 8000 },
  "Gemma-4-31B": { chat: 10000, refine: 8000 },
  "Kimi-K2.5": { chat: 10000, refine: 8000 },
  "MiMo-V2-Omni": { chat: 10000, refine: 8000 },
  "Qwen3.5-Flash": { chat: 10000, refine: 8000 },
};

const DEFAULT_TOKEN_CAPS: Record<TokenCapUsage, number> = {
  chat: 8000,
  refine: 6000,
};

export function getTokenCap(model: string, usage: TokenCapUsage): number {
  return MODEL_TOKEN_CAPS[model]?.[usage] ?? DEFAULT_TOKEN_CAPS[usage];
}
