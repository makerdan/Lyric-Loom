export const ALLOWED_MODELS = [
  "gpt-4o",
  "gpt-4o-mini",
  "gpt-4-turbo",
  "o1",
  "o1-mini",
  "o3-mini",
  "o4-mini",
] as const;

export type AllowedModel = (typeof ALLOWED_MODELS)[number];
