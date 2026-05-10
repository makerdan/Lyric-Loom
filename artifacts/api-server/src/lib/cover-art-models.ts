/**
 * Cover-art model registry. Provider, capabilities, native aspect ratios,
 * cost (in cover_art counter units), and minimum plan tier.
 *
 * NOTE: Costs are denominated in `cover_art` counter weight (1 weight = 1
 * "image generation" against the user's monthly quota). Premium models
 * cost 2 (so a Pro user with 200/month gets 100 premium gens).
 */
import type { Tier } from "@workspace/shared-config";

export type CoverArtCapability =
  | "generate"
  | "edit"
  | "variations"
  | "upscale"
  | "bg-removal"
  | "style-transfer";

export type CoverArtProvider = "flux" | "google" | "openai" | "stability" | "playground" | "kling";

export interface CoverArtModel {
  id: string;
  displayName: string;
  provider: CoverArtProvider;
  /** Underlying Poe bot id (or special "openai-images" sentinel for our server fallback). */
  poeBot: string;
  capabilities: CoverArtCapability[];
  nativeAspectRatios: string[];
  costCredits: number;
  minPlanTier: Tier;
  /** Free-tier accessible? */
  freeTier: boolean;
  description: string;
}

export const ASPECT_RATIO_FALLBACK = ["1:1", "4:5", "16:9", "9:16", "3:2", "2:3"] as const;

const STD = ["1:1", "4:5", "16:9", "9:16", "3:2", "2:3"];

export const COVER_ART_MODELS: CoverArtModel[] = [
  {
    id: "flux-schnell",
    displayName: "FLUX.1 Schnell",
    provider: "flux",
    poeBot: "FLUX-schnell",
    capabilities: ["generate"],
    nativeAspectRatios: STD,
    costCredits: 1,
    minPlanTier: "free",
    freeTier: true,
    description: "Fast, low-cost image generation. Good for ideation.",
  },
  {
    id: "flux-dev",
    displayName: "FLUX.1 Dev",
    provider: "flux",
    poeBot: "FLUX-dev",
    capabilities: ["generate", "variations"],
    nativeAspectRatios: STD,
    costCredits: 1,
    minPlanTier: "creator",
    freeTier: false,
    description: "Higher quality FLUX variant for serious cover work.",
  },
  {
    id: "flux-1.1-pro",
    displayName: "FLUX 1.1 Pro",
    provider: "flux",
    poeBot: "FLUX-1.1-pro",
    capabilities: ["generate", "variations", "edit"],
    nativeAspectRatios: STD,
    costCredits: 2,
    minPlanTier: "creator",
    freeTier: false,
    description: "Premium FLUX. Photorealistic and richly composed.",
  },
  {
    id: "imagen-4",
    displayName: "Imagen 4",
    provider: "google",
    poeBot: "Imagen-4",
    capabilities: ["generate"],
    nativeAspectRatios: ["1:1", "4:5", "16:9", "9:16"],
    costCredits: 2,
    minPlanTier: "creator",
    freeTier: false,
    description: "Google's premium photoreal generator.",
  },
  {
    id: "imagen-4-ultra",
    displayName: "Imagen 4 Ultra",
    provider: "google",
    poeBot: "Imagen-4-Ultra",
    capabilities: ["generate"],
    nativeAspectRatios: ["1:1", "4:5", "16:9", "9:16"],
    costCredits: 2,
    minPlanTier: "pro",
    freeTier: false,
    description: "Highest-quality Imagen. Pro plan only.",
  },
  {
    id: "gpt-image-1",
    displayName: "GPT-Image-1",
    provider: "openai",
    poeBot: "GPT-Image-1",
    capabilities: ["generate", "edit", "variations"],
    nativeAspectRatios: ["1:1", "3:2", "2:3"],
    costCredits: 2,
    minPlanTier: "creator",
    freeTier: false,
    description: "OpenAI image generator. Great for typography and layouts.",
  },
  {
    id: "gpt-image-2",
    displayName: "GPT-Image-2",
    provider: "openai",
    poeBot: "GPT-Image-2",
    capabilities: ["generate", "edit", "variations", "style-transfer"],
    nativeAspectRatios: ["1:1", "3:2", "2:3"],
    costCredits: 2,
    minPlanTier: "pro",
    freeTier: false,
    description: "Latest OpenAI image model. Pro plan only.",
  },
  {
    id: "dall-e-3",
    displayName: "DALL·E 3",
    provider: "openai",
    poeBot: "DALL-E-3",
    capabilities: ["generate"],
    nativeAspectRatios: ["1:1", "16:9", "9:16"],
    costCredits: 2,
    minPlanTier: "creator",
    freeTier: false,
    description: "Classic DALL·E. Strong with abstract concepts.",
  },
  {
    id: "sd-3.5-large",
    displayName: "Stable Diffusion 3.5 Large",
    provider: "stability",
    poeBot: "StableDiffusion3.5-Large",
    capabilities: ["generate", "variations"],
    nativeAspectRatios: STD,
    costCredits: 1,
    minPlanTier: "creator",
    freeTier: false,
    description: "Stability's flagship open model. Versatile.",
  },
  {
    id: "sdxl",
    displayName: "SDXL",
    provider: "stability",
    poeBot: "StableDiffusionXL",
    capabilities: ["generate"],
    nativeAspectRatios: STD,
    costCredits: 1,
    minPlanTier: "free",
    freeTier: true,
    description: "Stable Diffusion XL. Reliable workhorse.",
  },
  {
    id: "playground-v3",
    displayName: "Playground v3",
    provider: "playground",
    poeBot: "Playground-v3",
    capabilities: ["generate", "style-transfer"],
    nativeAspectRatios: STD,
    costCredits: 1,
    minPlanTier: "creator",
    freeTier: false,
    description: "Playground's latest. Stylized and artistic.",
  },
  {
    id: "playground-v2.5",
    displayName: "Playground v2.5",
    provider: "playground",
    poeBot: "Playground-v2.5",
    capabilities: ["generate"],
    nativeAspectRatios: STD,
    costCredits: 1,
    minPlanTier: "free",
    freeTier: true,
    description: "Free-tier Playground. Aesthetic outputs.",
  },
  {
    id: "kling-cinematic",
    displayName: "Kling Cinematic",
    provider: "kling",
    poeBot: "Kling-Image",
    capabilities: ["generate", "style-transfer"],
    nativeAspectRatios: ["16:9", "9:16", "1:1"],
    costCredits: 2,
    minPlanTier: "pro",
    freeTier: false,
    description: "MJ-style cinematic vibes. Pro plan only.",
  },
];

/** Capability fallback mapping for AI edit operations. */
export const EDIT_CAPABILITY_FALLBACK: Record<CoverArtCapability, string> = {
  generate: "flux-schnell",
  edit: "gpt-image-1",
  variations: "flux-dev",
  upscale: "flux-1.1-pro",
  "bg-removal": "gpt-image-1",
  "style-transfer": "playground-v3",
};

export function getCoverArtModel(id: string): CoverArtModel | undefined {
  return COVER_ART_MODELS.find((m) => m.id === id);
}

export function modelAllowedForTier(model: CoverArtModel, tier: Tier): boolean {
  if (tier === "admin") return true;
  if (model.minPlanTier === "free") return true;
  if (model.minPlanTier === "creator") return tier === "creator" || tier === "pro";
  return tier === "pro";
}
