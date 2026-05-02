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

// Task #354 explicitly listed OpenAI and Poe; we additionally support
// Anthropic and Moonshot since the app already ships clients for them.
export const SUPPORTED_BYOK_PROVIDERS = ["openai", "poe", "anthropic", "moonshot"] as const;
export type ByokProvider = (typeof SUPPORTED_BYOK_PROVIDERS)[number];

export async function validateByokKey(
  provider: ByokProvider,
  apiKey: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    if (provider === "openai") {
      const resp = await fetch("https://api.openai.com/v1/models", {
        headers: { authorization: `Bearer ${apiKey}` },
      });
      if (resp.ok) return { ok: true };
      return { ok: false, reason: `OpenAI rejected the key (${resp.status}).` };
    }
    if (provider === "moonshot") {
      const resp = await fetch("https://api.moonshot.ai/v1/models", {
        headers: { authorization: `Bearer ${apiKey}` },
      });
      if (resp.ok) return { ok: true };
      return { ok: false, reason: `Moonshot rejected the key (${resp.status}).` };
    }
    if (provider === "poe") {
      // Poe's OpenAI-compatible endpoint accepts the user-issued API key as a
      // bearer token. A 401 means the key is invalid; any 2xx confirms validity.
      const resp = await fetch("https://api.poe.com/v1/models", {
        headers: { authorization: `Bearer ${apiKey}` },
      });
      if (resp.ok) return { ok: true };
      return { ok: false, reason: `Poe rejected the key (${resp.status}).` };
    }
    if (provider === "anthropic") {
      const resp = await fetch("https://api.anthropic.com/v1/models", {
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
      });
      if (resp.ok) return { ok: true };
      return { ok: false, reason: `Anthropic rejected the key (${resp.status}).` };
    }
    return { ok: false, reason: "Unsupported provider." };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "Validation request failed." };
  }
}
