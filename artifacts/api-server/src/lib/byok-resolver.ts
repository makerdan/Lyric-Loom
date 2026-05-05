// Per-request BYOK client resolver. Priority: user's validated BYOK key →
// server credentials (openai/moonshot/poe) → BYOKRequiredError.
import { db, byokKeys } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import {
  openai,
  createMoonshotClient,
  createPoeClient,
  createByokClient,
  type OpenAI,
} from "@workspace/integrations-openai-ai-server";
import { modelProvider, modelRequiresBYOK, type ModelProvider } from "@workspace/shared-config";
import { decryptByokKey } from "./byok-crypto";
import { logger } from "./logger";

export type ResolvedClientSource = "byok" | "server";

export interface ResolvedAiClient {
  client: OpenAI;
  source: ResolvedClientSource;
  provider: ModelProvider;
}

// Thrown when a requiresBYOK model is requested without a validated user key.
// Routes catch this and return the structured 400 response.
export class BYOKRequiredError extends Error {
  readonly provider: ModelProvider;
  readonly model: string;

  constructor(provider: ModelProvider, model: string) {
    super(`A BYOK key for ${provider} is required to use ${model}.`);
    this.name = "BYOKRequiredError";
    this.provider = provider;
    this.model = model;
  }
}

// Provider IDs the server itself has credentials for. OpenAI is always on
// (its module throws at import time if env is missing); Moonshot/Poe are
// gated on their env vars since their clients are constructed lazily.
export function serverHasCredentialsFor(provider: ModelProvider): boolean {
  switch (provider) {
    case "openai":
      return true;
    case "moonshot":
      return !!process.env.MOONSHOT_API_KEY;
    case "poe":
      return !!process.env.POE_API_KEY;
    default:
      return false;
  }
}

function buildServerClient(provider: ModelProvider): OpenAI {
  switch (provider) {
    case "openai":
      return openai;
    case "moonshot":
      return createMoonshotClient();
    case "poe":
      return createPoeClient();
    default:
      throw new BYOKRequiredError(provider, "<unknown>");
  }
}

async function loadUserKey(userId: string, provider: ModelProvider): Promise<string | null> {
  const rows = await db
    .select()
    .from(byokKeys)
    .where(and(eq(byokKeys.userId, userId), eq(byokKeys.provider, provider)))
    .limit(1);
  const row = rows[0];
  // Treat keys with a non-null validationError as missing — they failed
  // background revalidation and must be re-saved before they can be used.
  if (!row || !row.validatedAt || row.validationError) return null;
  try {
    return decryptByokKey(row.encryptedKey);
  } catch (err) {
    logger.warn({ err, userId, provider }, "byok-resolver: failed to decrypt stored key");
    return null;
  }
}

export async function resolveAiClient(args: {
  userId: string;
  model: string;
}): Promise<ResolvedAiClient> {
  const { userId, model } = args;
  const provider = modelProvider(model);
  if (!provider) {
    // Unknown model: fall back to server OpenAI client. Routes' own
    // zod/planGate layer is responsible for rejecting unknown ids first.
    return { client: openai, source: "server", provider: "openai" };
  }

  const userKey = await loadUserKey(userId, provider);
  if (userKey) {
    return {
      client: createByokClient(provider, userKey),
      source: "byok",
      provider,
    };
  }

  if (modelRequiresBYOK(model)) {
    throw new BYOKRequiredError(provider, model);
  }

  if (serverHasCredentialsFor(provider)) {
    return { client: buildServerClient(provider), source: "server", provider };
  }

  throw new BYOKRequiredError(provider, model);
}

export function byokErrorResponse(err: BYOKRequiredError): {
  status: 400;
  body: {
    error: string;
    code: "byok_required";
    provider: ModelProvider;
    model: string;
    settingsUrl: string;
  };
} {
  return {
    status: 400,
    body: {
      error: err.message,
      code: "byok_required",
      provider: err.provider,
      model: err.model,
      settingsUrl: `/settings?tab=billing#byok-${err.provider}`,
    },
  };
}
