export const ALLOWED_MODELS = [
  "gpt-4o",
  "gpt-4o-mini",
  "gpt-4-turbo",
  "o1",
  "o1-mini",
  "o3-mini",
  "o4-mini",
  "kimi-k2",
  "kimi-k2.5",
] as const;

export const KIMI_MODELS: ReadonlySet<string> = new Set(["kimi-k2", "kimi-k2.5"]);

export type AllowedModel = (typeof ALLOWED_MODELS)[number];
