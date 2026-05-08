export const MODEL_GROUPS = [
  {
    label: "OpenAI — Reasoning",
    models: ["o4-mini", "o3", "o3-mini"] as const,
    labels: {} as Record<string, string>,
  },
  {
    label: "OpenAI — GPT-4.1",
    models: ["gpt-4.1", "gpt-4.1-mini", "gpt-4.1-nano"] as const,
    labels: {} as Record<string, string>,
  },
  {
    label: "OpenAI — GPT-4o",
    models: ["gpt-4o", "gpt-4o-mini"] as const,
    labels: {} as Record<string, string>,
  },
  {
    label: "Moonshot",
    models: ["kimi-k2.5", "kimi-k2.6"] as const,
    labels: {
      "kimi-k2.5": "Kimi-K2.5",
      "kimi-k2.6": "Kimi-K2.6 (BYOK)",
    } as Record<string, string>,
  },
  {
    label: "Poe",
    models: [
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
    ] as const,
    labels: {
      "Claude-Opus-4.7": "Claude Opus 4.7",
      "Claude-Opus-4.6": "Claude Opus 4.6",
      "Claude-Haiku-4.5": "Claude Haiku 4.5",
      "GPT-5.5-Pro": "GPT-5.5 Pro",
      "GPT-5.4": "GPT-5.4",
      "GPT-5.4-Mini": "GPT-5.4 Mini",
      "Gemini-3.1-Pro": "Gemini 3.1 Pro",
      "Gemma-4-31B": "Gemma 4 31B",
      "Kimi-K2.5": "Kimi-K2.5 (Poe)",
      "MiMo-V2-Omni": "MiMo V2 Omni",
      "Qwen3.5-Flash": "Qwen 3.5 Flash",
    } as Record<string, string>,
  },
] as const;

type ExtractModels<T> = T extends readonly (infer U)[] ? U : never;
type GroupModels = (typeof MODEL_GROUPS)[number]["models"];
export type EvolveModel = ExtractModels<GroupModels>;

export const AI_MODEL_FALLBACK: EvolveModel = "o4-mini";
