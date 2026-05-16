/**
 * Thin client for the billing endpoints. The OpenAPI spec doesn't yet cover
 * billing, so we hand-roll the fetch calls. All endpoints are session-scoped
 * via Clerk cookies — no extra auth wiring is needed in the browser.
 */

export interface QuotaErrorBody {
  code: "quota_exceeded" | "feature_locked" | "model_not_allowed";
  message: string;
  feature: string;
  counter?: string;
  limit?: number;
  used?: number;
  planRequired?: "free" | "creator" | "pro";
  upgradeUrl: string;
}

export interface BillingMe {
  tier: "free" | "creator" | "pro" | "admin";
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  byokDiscount: boolean;
  hasStripeCustomer: boolean;
  tierConfig: TierConfig;
  usage: Record<string, number>;
  addOns: Array<{ creditType: string; remaining: number; granted: number }>;
  byok: Array<{
    provider: string;
    keyHint: string;
    validated: boolean;
    validationError: string | null;
  }>;
  periodKey: string;
  stripeConfigured: boolean;
}

export interface TierConfig {
  id: "free" | "creator" | "pro" | "admin";
  name: string;
  tagline: string;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  byokDiscountUsd: number;
  highlights: string[];
  badge?: string;
  quotas: Record<string, number>;
  features: Record<string, { allowed: boolean; counter?: string; weight?: number }>;
  allowedModels: string[] | "all";
  maxKnowledgeDocs: number;
  maxKnowledgeStorageMb: number;
  maxSavedSongs: number;
}

export interface BillingPlans {
  tiers: Record<"free" | "creator" | "pro", TierConfig>;
  addOns: Record<
    string,
    {
      id: string;
      name: string;
      description: string;
      priceUsd: number;
      creditType: string;
      grants: number;
    }
  >;
}

async function jsonFetch<T>(input: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`/api${input}`, {
    credentials: "include",
    ...init,
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!resp.ok) {
    let body: unknown = null;
    try {
      body = await resp.json();
    } catch {
      // ignore
    }
    const msg =
      (body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error
        : null) ?? `HTTP ${resp.status}`;
    throw new Error(msg);
  }
  return (await resp.json()) as T;
}

export function fetchBillingMe(): Promise<BillingMe> {
  return jsonFetch<BillingMe>("/billing/me");
}

export function fetchBillingPlans(): Promise<BillingPlans> {
  return jsonFetch<BillingPlans>("/billing/plans");
}

export interface PromoCodeResult {
  valid: true;
  promotionCodeId: string;
  code: string;
  discountType: "percent" | "amount";
  percentOff: number | null;
  amountOffCents: number | null;
  amountOffCurrency: string | null;
  description: string;
  applicableTiers: "all" | Array<{ tier: "creator" | "pro"; interval: "month" | "year" }>;
}

export function validatePromoCode(code: string): Promise<PromoCodeResult> {
  return jsonFetch<PromoCodeResult>("/billing/validate-promo", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

export function startSubscriptionCheckout(args: {
  tier: "creator" | "pro";
  interval: "month" | "year";
  promotionCodeId?: string;
}): Promise<{ url: string }> {
  return jsonFetch<{ url: string }>("/billing/checkout", {
    method: "POST",
    body: JSON.stringify(args),
  });
}

export function startAddOnCheckout(packId: string): Promise<{ url: string }> {
  return jsonFetch<{ url: string }>("/billing/addon-checkout", {
    method: "POST",
    body: JSON.stringify({ packId }),
  });
}

export function openBillingPortal(): Promise<{ url: string }> {
  return jsonFetch<{ url: string }>("/billing/portal", { method: "POST" });
}

export function cancelSubscription(): Promise<{ ok: true; cancelAtPeriodEnd: boolean }> {
  return jsonFetch("/billing/cancel", { method: "POST" });
}

/**
 * Provider catalog for the BYOK Settings UI. Order is significant — OpenAI
 * first, then alphabetical — and matches the server-side
 * `SUPPORTED_BYOK_PROVIDERS` list. `getKeyUrl` points the user at the
 * provider's API-key dashboard so the UI can render an explicit "Get a key"
 * link next to every row.
 */
export const BYOK_PROVIDER_INFO = [
  {
    id: "openai",
    label: "OpenAI",
    keyUrl: "https://platform.openai.com/api-keys",
    placeholder: "sk-…",
  },
  {
    id: "anthropic",
    label: "Anthropic",
    keyUrl: "https://console.anthropic.com/settings/keys",
    placeholder: "sk-ant-…",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    keyUrl: "https://platform.deepseek.com/api_keys",
    placeholder: "sk-…",
  },
  {
    id: "google",
    label: "Google Gemini",
    keyUrl: "https://aistudio.google.com/app/apikey",
    placeholder: "AIza…",
  },
  {
    id: "groq",
    label: "Groq",
    keyUrl: "https://console.groq.com/keys",
    placeholder: "gsk_…",
  },
  {
    id: "mistral",
    label: "Mistral",
    keyUrl: "https://console.mistral.ai/api-keys/",
    placeholder: "…",
  },
  {
    id: "moonshot",
    label: "Moonshot (Kimi)",
    keyUrl: "https://platform.moonshot.ai/console/api-keys",
    placeholder: "sk-…",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    keyUrl: "https://openrouter.ai/keys",
    placeholder: "sk-or-…",
  },
  {
    id: "poe",
    label: "Poe",
    keyUrl: "https://poe.com/api_key",
    placeholder: "…",
  },
  {
    id: "xai",
    label: "xAI Grok",
    keyUrl: "https://console.x.ai/",
    placeholder: "xai-…",
  },
] as const;

export const BYOK_PROVIDERS = BYOK_PROVIDER_INFO.map((p) => p.id);
export type ByokProvider = (typeof BYOK_PROVIDER_INFO)[number]["id"];

export function saveByokKey(args: { provider: ByokProvider; apiKey: string }): Promise<{
  ok: true;
  provider: string;
  keyHint: string;
  validated: boolean;
  models: string[];
}> {
  return jsonFetch("/billing/byok", {
    method: "POST",
    body: JSON.stringify(args),
  });
}

export function deleteByokKey(provider: ByokProvider): Promise<{ ok: true }> {
  return jsonFetch(`/billing/byok/${provider}`, { method: "DELETE" });
}

export function revalidateStoredByokKey(provider: ByokProvider): Promise<{
  ok: boolean;
  valid: boolean;
  error?: string;
}> {
  return jsonFetch(`/billing/byok/${provider}/revalidate`, { method: "POST" });
}

export function validateByokKey(args: {
  provider: ByokProvider;
  apiKey: string;
}): Promise<{ ok: true; provider: string; models: string[] }> {
  return jsonFetch("/settings/byok/validate", {
    method: "POST",
    body: JSON.stringify(args),
  });
}

export interface AvailableModel {
  id: string;
  provider: import("@workspace/shared-config").ModelProvider;
  displayName: string;
  vision: boolean;
  requiresBYOK: boolean;
  available: boolean;
  source: "byok" | "server" | "locked";
  lockedReason: "plan" | "byok" | null;
}

export function fetchAvailableModels(): Promise<{
  tier: "free" | "creator" | "pro";
  models: AvailableModel[];
}> {
  return jsonFetch("/settings/available-models");
}
