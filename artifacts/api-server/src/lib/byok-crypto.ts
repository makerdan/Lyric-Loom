import crypto from "node:crypto";

const ALGO = "aes-256-gcm";
const IV_LEN = 12;
const TAG_LEN = 16;

function getKey(): Buffer {
  const explicit = process.env.BYOK_ENCRYPTION_KEY;
  if (explicit && explicit.length >= 32) {
    return crypto.createHash("sha256").update(explicit).digest();
  }
  const fallback =
    process.env.CLERK_SECRET_KEY ??
    process.env.STRIPE_WEBHOOK_SECRET ??
    process.env.SESSION_SECRET ??
    "lyric-loom-byok-fallback";
  return crypto.createHash("sha256").update(fallback).digest();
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

export const SUPPORTED_BYOK_PROVIDERS = ["openai", "anthropic", "moonshot"] as const;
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
