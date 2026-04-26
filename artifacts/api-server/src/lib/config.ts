import { ALLOWED_MODELS } from "@workspace/shared-config";

export { ALLOWED_MODELS, type AllowedModel } from "@workspace/shared-config";

export const AI_MODEL: (typeof ALLOWED_MODELS)[number] = "o4-mini";

export type TokenCapUsage = "chat" | "refine";

const MODEL_TOKEN_CAPS: Partial<Record<string, Record<TokenCapUsage, number>>> = {
  "gpt-4o": { chat: 8000, refine: 6000 },
  "gpt-4o-mini": { chat: 8000, refine: 6000 },
  "gpt-4-turbo": { chat: 8000, refine: 6000 },
  o1: { chat: 8000, refine: 6000 },
  "o1-mini": { chat: 8000, refine: 6000 },
  "o3-mini": { chat: 8000, refine: 6000 },
  "o4-mini": { chat: 8000, refine: 6000 },
  "kimi-k2": { chat: 10000, refine: 8000 },
  "kimi-k2.5": { chat: 10000, refine: 8000 },
};

const DEFAULT_TOKEN_CAPS: Record<TokenCapUsage, number> = {
  chat: 8000,
  refine: 6000,
};

export function getTokenCap(model: string, usage: TokenCapUsage): number {
  return MODEL_TOKEN_CAPS[model]?.[usage] ?? DEFAULT_TOKEN_CAPS[usage];
}
