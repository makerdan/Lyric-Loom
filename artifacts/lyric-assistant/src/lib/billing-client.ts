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
  tier: "free" | "creator" | "pro";
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  byokDiscount: boolean;
  hasStripeCustomer: boolean;
  tierConfig: TierConfig;
  usage: Record<string, number>;
  addOns: Array<{ creditType: string; remaining: number; granted: number }>;
  byok: Array<{ provider: string; keyHint: string; validated: boolean }>;
  periodKey: string;
  stripeConfigured: boolean;
}

export interface TierConfig {
  id: "free" | "creator" | "pro";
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

export function startSubscriptionCheckout(args: {
  tier: "creator" | "pro";
  interval: "month" | "year";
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

export const BYOK_PROVIDERS = ["openai", "poe", "anthropic", "moonshot"] as const;
export type ByokProvider = (typeof BYOK_PROVIDERS)[number];

export function saveByokKey(args: {
  provider: ByokProvider;
  apiKey: string;
}): Promise<{ ok: true; provider: string; keyHint: string; validated: boolean }> {
  return jsonFetch("/billing/byok", {
    method: "POST",
    body: JSON.stringify(args),
  });
}

export function deleteByokKey(provider: ByokProvider): Promise<{ ok: true }> {
  return jsonFetch(`/billing/byok/${provider}`, { method: "DELETE" });
}
