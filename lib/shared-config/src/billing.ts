export const TIERS = ["free", "creator", "pro", "admin"] as const;
export type Tier = (typeof TIERS)[number];

export const COUNTER_TYPES = [
  "lyric_generation",
  "cover_art",
  "kb_storage_mb",
  "deep_pass",
  "variant_forge_run",
  "rhymesmith",
  "deconstructor",
  "style_discovery",
  "help",
  "song_explainer",
] as const;
export type CounterType = (typeof COUNTER_TYPES)[number];

export const FEATURES = [
  "chat",
  "evolve",
  "evolve_deep_pass",
  "variant_forge",
  "rhymesmith",
  "deconstructor",
  "style_discovery",
  "help",
  "knowledge_upload",
  "cover_art",
  "suno_send",
  "byok",
  "song_branches",
  "song_overview",
  "song_explainer",
] as const;
export type Feature = (typeof FEATURES)[number];

export interface FeatureGate {
  allowed: boolean;
  counter?: CounterType;
  weight?: number;
}

export interface TierConfig {
  id: Tier;
  name: string;
  tagline: string;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  byokDiscountUsd: number;
  highlights: string[];
  badge?: string;
  /**
   * Hidden tiers are not returned by the public /billing/plans endpoint and
   * must never appear on the pricing page. Currently only "admin".
   */
  hidden?: boolean;
  quotas: Partial<Record<CounterType, number>>;
  features: Record<Feature, FeatureGate>;
  allowedModels: readonly string[] | "all";
  maxKnowledgeDocs: number;
  maxKnowledgeStorageMb: number;
  maxSavedSongs: number;
}

const FREE_MODELS = ["gpt-4o-mini", "kimi-k2.5", "kimi-k2.6"] as const;
const CREATOR_MODELS = [
  "gpt-4o-mini",
  "gpt-4o",
  "kimi-k2.5",
  "kimi-k2.6",
  "GPT-5.4-Mini",
  "Kimi-K2.5",
  "Gemma-4-31B",
  "Qwen3.5-Flash",
  "MiMo-V2-Omni",
  "Claude-Haiku-4.5",
] as const;

const UNLIMITED = 999_000_000;

export const TIER_CONFIG: Record<Tier, TierConfig> = {
  admin: {
    id: "admin",
    name: "Admin",
    tagline: "Complimentary full access — $0 forever.",
    monthlyPriceUsd: 0,
    annualPriceUsd: 0,
    byokDiscountUsd: 0,
    hidden: true,
    highlights: [
      "Unlimited lyric generations",
      "All models unlocked",
      "All features enabled",
      "Unlimited Knowledge Base storage",
      "Unlimited saved songs",
    ],
    quotas: {
      lyric_generation: UNLIMITED,
      cover_art: UNLIMITED,
      kb_storage_mb: UNLIMITED,
      deep_pass: UNLIMITED,
      variant_forge_run: UNLIMITED,
      rhymesmith: UNLIMITED,
      deconstructor: UNLIMITED,
      style_discovery: UNLIMITED,
      help: UNLIMITED,
      song_explainer: UNLIMITED,
    },
    features: {
      chat: { allowed: true, counter: "lyric_generation", weight: 1 },
      evolve: { allowed: true, counter: "lyric_generation", weight: 1 },
      evolve_deep_pass: { allowed: true, counter: "deep_pass", weight: 1 },
      variant_forge: { allowed: true, counter: "variant_forge_run", weight: 1 },
      rhymesmith: { allowed: true, counter: "rhymesmith", weight: 1 },
      deconstructor: { allowed: true, counter: "deconstructor", weight: 1 },
      style_discovery: { allowed: true, counter: "style_discovery", weight: 1 },
      help: { allowed: true, counter: "help", weight: 1 },
      knowledge_upload: { allowed: true, counter: "kb_storage_mb", weight: 1 },
      cover_art: { allowed: true, counter: "cover_art", weight: 1 },
      suno_send: { allowed: true },
      byok: { allowed: true },
      song_branches: { allowed: true },
      song_overview: { allowed: true },
      song_explainer: { allowed: true, counter: "song_explainer", weight: 1 },
    },
    allowedModels: "all",
    maxKnowledgeDocs: UNLIMITED,
    maxKnowledgeStorageMb: UNLIMITED,
    maxSavedSongs: UNLIMITED,
  },
  free: {
    id: "free",
    name: "Free",
    tagline: "Try Lyric Loom with a generous monthly allowance.",
    monthlyPriceUsd: 0,
    annualPriceUsd: 0,
    byokDiscountUsd: 0,
    highlights: [
      "10 lyric generations per month",
      "GPT-4o Mini and Kimi K2.5 models",
      "Lyric Lens read-only insights",
      "Music Terms Database (full)",
      "5 saved songs in your library",
    ],
    quotas: {
      lyric_generation: 10,
      cover_art: 10,
      kb_storage_mb: 5,
      deep_pass: 0,
      variant_forge_run: 0,
      rhymesmith: 20,
      deconstructor: 20,
      style_discovery: 20,
      help: 30,
      song_explainer: 10,
    },
    features: {
      chat: { allowed: true, counter: "lyric_generation", weight: 1 },
      evolve: { allowed: true, counter: "lyric_generation", weight: 1 },
      evolve_deep_pass: { allowed: false, counter: "deep_pass", weight: 1 },
      variant_forge: { allowed: false, counter: "variant_forge_run", weight: 6 },
      rhymesmith: { allowed: true, counter: "rhymesmith", weight: 1 },
      deconstructor: { allowed: true, counter: "deconstructor", weight: 1 },
      style_discovery: { allowed: true, counter: "style_discovery", weight: 1 },
      help: { allowed: true, counter: "help", weight: 1 },
      knowledge_upload: { allowed: true, counter: "kb_storage_mb", weight: 1 },
      cover_art: { allowed: true, counter: "cover_art", weight: 1 },
      suno_send: { allowed: false },
      byok: { allowed: false },
      song_branches: { allowed: false },
      song_overview: { allowed: true },
      song_explainer: { allowed: true, counter: "song_explainer", weight: 1 },
    },
    allowedModels: FREE_MODELS,
    maxKnowledgeDocs: 5,
    maxKnowledgeStorageMb: 5,
    maxSavedSongs: 5,
  },
  creator: {
    id: "creator",
    name: "Creator",
    tagline: "Built for serious solo songwriters who ship songs every week.",
    monthlyPriceUsd: 9,
    annualPriceUsd: 90,
    byokDiscountUsd: 3,
    badge: "Most popular",
    highlights: [
      "200 lyric generations per month",
      "All standard chat models (GPT-4o, Claude Haiku, Gemma, Kimi…)",
      "Variant Forge unlocked",
      "Suno Send & Cover Art unlocked",
      "Song branches & version history",
      "100 MB Knowledge Base storage",
      "Bring your own API key for −$3/mo",
    ],
    quotas: {
      lyric_generation: 200,
      cover_art: 30,
      kb_storage_mb: 100,
      deep_pass: 50,
      variant_forge_run: 30,
      rhymesmith: 1000,
      deconstructor: 1000,
      style_discovery: 1000,
      help: 500,
      song_explainer: 500,
    },
    features: {
      chat: { allowed: true, counter: "lyric_generation", weight: 1 },
      evolve: { allowed: true, counter: "lyric_generation", weight: 1 },
      evolve_deep_pass: { allowed: true, counter: "deep_pass", weight: 1 },
      variant_forge: { allowed: true, counter: "variant_forge_run", weight: 1 },
      rhymesmith: { allowed: true, counter: "rhymesmith", weight: 1 },
      deconstructor: { allowed: true, counter: "deconstructor", weight: 1 },
      style_discovery: { allowed: true, counter: "style_discovery", weight: 1 },
      help: { allowed: true, counter: "help", weight: 1 },
      knowledge_upload: { allowed: true, counter: "kb_storage_mb", weight: 1 },
      cover_art: { allowed: true, counter: "cover_art", weight: 1 },
      suno_send: { allowed: true },
      byok: { allowed: true },
      song_branches: { allowed: true },
      song_overview: { allowed: true },
      song_explainer: { allowed: true, counter: "song_explainer", weight: 1 },
    },
    allowedModels: CREATOR_MODELS,
    maxKnowledgeDocs: 50,
    maxKnowledgeStorageMb: 100,
    maxSavedSongs: 500,
  },
  pro: {
    id: "pro",
    name: "Pro",
    tagline: "Power users — every premium model, no limits, every gate open.",
    monthlyPriceUsd: 24,
    annualPriceUsd: 240,
    byokDiscountUsd: 8,
    highlights: [
      "1,000 lyric generations per month",
      "All premium models (Claude Opus 4.7, GPT-5.5 Pro, Gemini 3.1 Pro…)",
      "Unlimited Variant Forge & deep-pass evolves",
      "200 cover art images per month",
      "1 GB Knowledge Base storage",
      "Priority Suno Send queue",
      "Bring your own API key for −$8/mo",
    ],
    quotas: {
      lyric_generation: 1000,
      cover_art: 200,
      kb_storage_mb: 1000,
      deep_pass: 500,
      variant_forge_run: 200,
      rhymesmith: 10000,
      deconstructor: 10000,
      style_discovery: 10000,
      help: 5000,
      song_explainer: 5000,
    },
    features: {
      chat: { allowed: true, counter: "lyric_generation", weight: 1 },
      evolve: { allowed: true, counter: "lyric_generation", weight: 1 },
      evolve_deep_pass: { allowed: true, counter: "deep_pass", weight: 1 },
      variant_forge: { allowed: true, counter: "variant_forge_run", weight: 1 },
      rhymesmith: { allowed: true, counter: "rhymesmith", weight: 1 },
      deconstructor: { allowed: true, counter: "deconstructor", weight: 1 },
      style_discovery: { allowed: true, counter: "style_discovery", weight: 1 },
      help: { allowed: true, counter: "help", weight: 1 },
      knowledge_upload: { allowed: true, counter: "kb_storage_mb", weight: 1 },
      cover_art: { allowed: true, counter: "cover_art", weight: 1 },
      suno_send: { allowed: true },
      byok: { allowed: true },
      song_branches: { allowed: true },
      song_overview: { allowed: true },
      song_explainer: { allowed: true, counter: "song_explainer", weight: 1 },
    },
    allowedModels: "all",
    maxKnowledgeDocs: 500,
    maxKnowledgeStorageMb: 1000,
    maxSavedSongs: 5000,
  },
};

export const ADD_ON_PACKS = {
  generation_pack: {
    id: "generation_pack",
    name: "Generation Pack",
    description: "+50 lyric generations that roll over month to month (used after monthly quota).",
    priceUsd: 7,
    creditType: "lyric_generation" as CounterType,
    grants: 50,
  },
  cover_art_pack: {
    id: "cover_art_pack",
    name: "Cover Art Pack",
    description: "+25 cover art images that roll over month to month.",
    priceUsd: 5,
    creditType: "cover_art" as CounterType,
    grants: 25,
  },
} as const;

export type AddOnPackId = keyof typeof ADD_ON_PACKS;

export function getTierConfig(tier: string | null | undefined): TierConfig {
  const t = (tier ?? "free") as Tier;
  return TIER_CONFIG[t] ?? TIER_CONFIG.free;
}

export function isModelAllowedForTier(model: string, tier: Tier): boolean {
  const cfg = TIER_CONFIG[tier];
  if (cfg.allowedModels === "all") return true;
  return cfg.allowedModels.includes(model);
}

export function currentPeriodKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export interface QuotaErrorBody {
  code: "quota_exceeded" | "feature_locked" | "model_not_allowed";
  message: string;
  feature: Feature;
  counter?: CounterType;
  limit?: number;
  used?: number;
  planRequired?: Tier;
  upgradeUrl: string;
}
