import crypto from "node:crypto";

const ALGO = "aes-256-gcm";
const IV_LEN = 12;
const TAG_LEN = 16;

/**
 * Returns the AES-256 key used to encrypt BYOK provider keys at rest. We
 * REQUIRE a dedicated `BYOK_ENCRYPTION_KEY` env var of at least 32 chars and
 * deliberately have NO fallback — falling back to a hash of e.g.
 * CLERK_SECRET_KEY would make the encryption key predictable across
 * environments and weaken protection of stored third-party API keys.
 */
function getKey(): Buffer {
  const explicit = process.env.BYOK_ENCRYPTION_KEY;
  if (!explicit || explicit.length < 32) {
    throw new Error(
      "BYOK_ENCRYPTION_KEY env var must be set to a strong random string of at least 32 characters before BYOK keys can be saved.",
    );
  }
  return crypto.createHash("sha256").update(explicit).digest();
}

export function isByokEncryptionConfigured(): boolean {
  const key = process.env.BYOK_ENCRYPTION_KEY;
  return !!key && key.length >= 32;
}

export function encryptByokKey(plaintext: string): string {
  const key = getKey();
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString("base64");
}

export function decryptByokKey(encoded: string): string {
  const key = getKey();
  const buf = Buffer.from(encoded, "base64");
  const iv = buf.subarray(0, IV_LEN);
  const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
  const enc = buf.subarray(IV_LEN + TAG_LEN);
  const decipher = crypto.createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
}

export function hintFromKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return "••••";
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

/**
 * The complete list of provider namespaces a user can BYOK against. The order
 * is preserved by the UI (OpenAI first, alphabetical thereafter). Adding a
 * new entry here is the only required change to introduce a new provider —
 * the resolver, billing flow, and Settings UI all derive from this list.
 */
export const SUPPORTED_BYOK_PROVIDERS = [
  "openai",
  "anthropic",
  "google",
  "xai",
  "mistral",
  "deepseek",
  "groq",
  "openrouter",
  "moonshot",
  "poe",
] as const;
export type ByokProvider = (typeof SUPPORTED_BYOK_PROVIDERS)[number];

/**
 * Per-provider validation endpoint. Every provider on this list exposes a
 * lightweight `GET /v1/models` endpoint that returns a 200 for valid keys
 * and a 401/403 for invalid keys, which is exactly what we need to dry-run
 * a key before storing it. We use a single helper because the call shape
 * (auth header style) only differs for Anthropic.
 */
const VALIDATION_ENDPOINTS: Record<
  ByokProvider,
  { url: string; auth: "bearer" | "anthropic" | "x-goog-api-key" }
> = {
  openai: { url: "https://api.openai.com/v1/models", auth: "bearer" },
  anthropic: { url: "https://api.anthropic.com/v1/models", auth: "anthropic" },
  google: {
    url: "https://generativelanguage.googleapis.com/v1beta/openai/models",
    auth: "bearer",
  },
  xai: { url: "https://api.x.ai/v1/models", auth: "bearer" },
  mistral: { url: "https://api.mistral.ai/v1/models", auth: "bearer" },
  deepseek: { url: "https://api.deepseek.com/v1/models", auth: "bearer" },
  groq: { url: "https://api.groq.com/openai/v1/models", auth: "bearer" },
  openrouter: { url: "https://openrouter.ai/api/v1/models", auth: "bearer" },
  moonshot: { url: "https://api.moonshot.ai/v1/models", auth: "bearer" },
  poe: { url: "https://api.poe.com/v1/models", auth: "bearer" },
};

export interface ByokValidationResult {
  ok: boolean;
  reason?: string;
  /** Optional list of model IDs the provider reported as available to this key. */
  models?: string[];
}

export async function validateByokKey(
  provider: ByokProvider,
  apiKey: string,
): Promise<ByokValidationResult> {
  const endpoint = VALIDATION_ENDPOINTS[provider];
  if (!endpoint) {
    return { ok: false, reason: "Unsupported provider." };
  }
  const headers: Record<string, string> = { accept: "application/json" };
  if (endpoint.auth === "anthropic") {
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
  } else {
    headers.authorization = `Bearer ${apiKey}`;
  }
  try {
    const resp = await fetch(endpoint.url, { headers });
    if (!resp.ok) {
      return {
        ok: false,
        reason: `${provider} rejected the key (HTTP ${resp.status}).`,
      };
    }
    // Best-effort model list extraction — every endpoint in this table either
    // returns `{data: [{id}, ...]}` (OpenAI shape) or `{models: [{name}, ...]}`
    // (Anthropic shape). We tolerate either; failure to parse is non-fatal.
    let models: string[] | undefined;
    try {
      const body = (await resp.json()) as {
        data?: Array<{ id?: string; name?: string }>;
        models?: Array<{ id?: string; name?: string }>;
      };
      const list = body.data ?? body.models ?? [];
      const ids = list.map((m) => m.id ?? m.name).filter((s): s is string => !!s);
      if (ids.length > 0) models = ids;
    } catch {
      // ignore — validation result is what matters
    }
    return { ok: true, models };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Validation request failed.",
    };
  }
}
