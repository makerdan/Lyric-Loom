import OpenAI from "openai";

if (!process.env.AI_INTEGRATIONS_OPENAI_BASE_URL) {
  throw new Error(
    "AI_INTEGRATIONS_OPENAI_BASE_URL must be set. Did you forget to provision the OpenAI AI integration?",
  );
}

if (!process.env.AI_INTEGRATIONS_OPENAI_API_KEY) {
  throw new Error(
    "AI_INTEGRATIONS_OPENAI_API_KEY must be set. Did you forget to provision the OpenAI AI integration?",
  );
}

export const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

export function createEmbeddingClient(): OpenAI | null {
  if (!process.env.OPENAI_EMBEDDING_API_KEY) {
    console.warn(
      "[integrations-openai-ai-server] OPENAI_EMBEDDING_API_KEY is not set; " +
        "semantic search will degrade gracefully to tag-only mode.",
    );
    return null;
  }
  return new OpenAI({
    apiKey: process.env.OPENAI_EMBEDDING_API_KEY,
    baseURL: "https://api.openai.com/v1",
  });
}

export function createMoonshotClient(): OpenAI {
  if (!process.env.MOONSHOT_API_KEY) {
    throw new Error("MOONSHOT_API_KEY must be set to use Kimi models.");
  }
  return new OpenAI({
    apiKey: process.env.MOONSHOT_API_KEY,
    baseURL: "https://api.moonshot.ai/v1",
  });
}

export function createPoeClient(): OpenAI {
  if (!process.env.POE_API_KEY) {
    throw new Error("POE_API_KEY must be set to use Poe models.");
  }
  return new OpenAI({
    apiKey: process.env.POE_API_KEY,
    baseURL: "https://api.poe.com/v1",
  });
}

// OpenAI-compatible base URLs per BYOK provider. Anthropic and Google
// expose official OpenAI-compat layers at these paths; the rest are
// OpenAI-compat by design.
export const BYOK_PROVIDER_BASE_URLS: Record<string, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  google: "https://generativelanguage.googleapis.com/v1beta/openai",
  xai: "https://api.x.ai/v1",
  mistral: "https://api.mistral.ai/v1",
  deepseek: "https://api.deepseek.com/v1",
  groq: "https://api.groq.com/openai/v1",
  openrouter: "https://openrouter.ai/api/v1",
  moonshot: "https://api.moonshot.ai/v1",
  poe: "https://api.poe.com/v1",
};

// Some providers want extra headers on every request — Anthropic requires
// the `anthropic-version` header even on its OpenAI-compat layer.
const BYOK_PROVIDER_DEFAULT_HEADERS: Record<string, Record<string, string>> = {
  anthropic: { "anthropic-version": "2023-06-01" },
};

export function createByokClient(provider: string, apiKey: string): OpenAI {
  const baseURL = BYOK_PROVIDER_BASE_URLS[provider];
  if (!baseURL) {
    throw new Error(`Unknown BYOK provider: ${provider}`);
  }
  const defaultHeaders = BYOK_PROVIDER_DEFAULT_HEADERS[provider];
  return new OpenAI({
    apiKey,
    baseURL,
    ...(defaultHeaders ? { defaultHeaders } : {}),
  });
}
