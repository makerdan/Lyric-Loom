import type { Request, Response } from "express";
import { KIMI_MODELS, POE_MODELS, modelProvider } from "@workspace/shared-config";
import type { OpenAI } from "@workspace/integrations-openai-ai-server";
import { resolveAiClient, BYOKRequiredError } from "./byok-resolver";
import { canAttempt, recordSuccess, recordFailure } from "./ai-circuit-breaker";
import { logger } from "./logger";

/** Poe model used as the universal fallback when a provider call fails. */
export const FALLBACK_MODEL = "Gemini-3.1-Pro";
export const FALLBACK_PROVIDER = "poe" as const;
export const FALLBACK_HEADER = "X-AI-Fallback";

export interface MakeRequestCtx {
  client: OpenAI;
  model: string;
  useCompatMode: boolean;
}

export type MakeRequest<T> = (ctx: MakeRequestCtx) => Promise<T>;

export interface AiCallSuccess<T> {
  result: T;
  modelUsed: string;
  usedFallback: boolean;
  fallbackError?: unknown;
}

export interface RunAiOpts<T> {
  userId: string;
  primaryModel: string;
  primaryClient: OpenAI;
  /** Whether the primary client expects json_object (Kimi/Poe) instead of json_schema. */
  primaryUseCompatMode?: boolean;
  /** Short label used in logs (e.g. "deconstructor", "chat"). */
  label: string;
  makeRequest: MakeRequest<T>;
}

export class AiUnavailableError extends Error {
  readonly primaryModel: string;
  readonly fallbackModel: string | null;
  readonly primaryError: unknown;
  readonly fallbackError: unknown;

  constructor(args: {
    primaryModel: string;
    fallbackModel: string | null;
    primaryError: unknown;
    fallbackError: unknown;
    detail: string;
  }) {
    super(args.detail);
    this.name = "AiUnavailableError";
    this.primaryModel = args.primaryModel;
    this.fallbackModel = args.fallbackModel;
    this.primaryError = args.primaryError;
    this.fallbackError = args.fallbackError;
  }
}

function isCompatModel(model: string): boolean {
  return KIMI_MODELS.has(model) || POE_MODELS.has(model);
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Execute an AI completion through the per-provider circuit breaker. On any
 * primary failure (or when the primary breaker is open) we transparently
 * retry against the Poe Gemini 3.1 Pro fallback. Throws AiUnavailableError
 * when both primary and fallback are unable to complete the request.
 *
 * `makeRequest` MUST throw on provider/transport errors (we treat any throw
 * as a circuit-relevant failure). Parsing/validation of the result should
 * happen *outside* this wrapper so that schema errors do not trip the
 * breaker.
 */
export async function runAiCompletion<T>(opts: RunAiOpts<T>): Promise<AiCallSuccess<T>> {
  const { userId, primaryModel, primaryClient, label, makeRequest } = opts;
  const primaryProvider = modelProvider(primaryModel) ?? "openai";
  const primaryUseCompatMode = opts.primaryUseCompatMode ?? isCompatModel(primaryModel);

  let primaryError: unknown = null;
  const breakerSkipped = !canAttempt(primaryProvider);

  if (!breakerSkipped) {
    try {
      const result = await makeRequest({
        client: primaryClient,
        model: primaryModel,
        useCompatMode: primaryUseCompatMode,
      });
      recordSuccess(primaryProvider);
      return { result, modelUsed: primaryModel, usedFallback: false };
    } catch (err) {
      primaryError = err;
      recordFailure(primaryProvider);
      logger.warn(
        { label, primaryModel, provider: primaryProvider, err: errMsg(err) },
        "ai-call: primary provider failed; attempting fallback",
      );
    }
  } else {
    logger.warn(
      { label, primaryModel, provider: primaryProvider },
      "ai-call: primary breaker open; skipping primary and going straight to fallback",
    );
    primaryError = new Error(`circuit breaker open for ${primaryProvider}`);
  }

  // Fallback path
  if (primaryModel === FALLBACK_MODEL) {
    // Already on fallback — nothing else to try.
    throw new AiUnavailableError({
      primaryModel,
      fallbackModel: null,
      primaryError,
      fallbackError: null,
      detail: "AI provider is unavailable. Please try again shortly.",
    });
  }

  if (!canAttempt(FALLBACK_PROVIDER)) {
    logger.error(
      { label, primaryModel, fallbackModel: FALLBACK_MODEL },
      "ai-call: fallback breaker also open",
    );
    throw new AiUnavailableError({
      primaryModel,
      fallbackModel: FALLBACK_MODEL,
      primaryError,
      fallbackError: new Error(`circuit breaker open for ${FALLBACK_PROVIDER}`),
      detail: "AI provider is unavailable. Please try again shortly.",
    });
  }

  let fallbackClient: OpenAI;
  try {
    const resolved = await resolveAiClient({ userId, model: FALLBACK_MODEL });
    fallbackClient = resolved.client;
  } catch (err) {
    // Most commonly BYOKRequiredError when POE_API_KEY is not configured
    // and the user has not added their own Poe key.
    const detail =
      err instanceof BYOKRequiredError
        ? "Fallback provider not configured."
        : "Could not initialise fallback provider.";
    logger.error(
      { label, primaryModel, err: errMsg(err) },
      "ai-call: failed to resolve fallback client",
    );
    throw new AiUnavailableError({
      primaryModel,
      fallbackModel: FALLBACK_MODEL,
      primaryError,
      fallbackError: err,
      detail,
    });
  }

  logger.info(
    { label, primaryModel, fallbackModel: FALLBACK_MODEL },
    "ai-call: invoking fallback provider",
  );

  try {
    const result = await makeRequest({
      client: fallbackClient,
      model: FALLBACK_MODEL,
      useCompatMode: true,
    });
    recordSuccess(FALLBACK_PROVIDER);
    return {
      result,
      modelUsed: FALLBACK_MODEL,
      usedFallback: true,
      fallbackError: undefined,
    };
  } catch (fallbackErr) {
    recordFailure(FALLBACK_PROVIDER);
    logger.error(
      {
        label,
        primaryModel,
        fallbackModel: FALLBACK_MODEL,
        primaryErr: errMsg(primaryError),
        fallbackErr: errMsg(fallbackErr),
      },
      "ai-call: both primary and fallback failed",
    );
    throw new AiUnavailableError({
      primaryModel,
      fallbackModel: FALLBACK_MODEL,
      primaryError,
      fallbackError: fallbackErr,
      detail: "AI provider is unavailable. Please try again shortly.",
    });
  }
}

/** Sets the X-AI-Fallback header when the call escalated to the fallback model. */
export function applyFallbackHeader(res: Response, modelUsed: string, usedFallback: boolean): void {
  if (usedFallback) {
    res.setHeader(FALLBACK_HEADER, modelUsed);
  }
}

/**
 * Standardised 502 response body for AiUnavailableError. When `req` is
 * provided we surface the pino-http request id (`req.id`) as `requestId`
 * so support can correlate the failure with server logs.
 */
export function aiUnavailableResponse(
  err: AiUnavailableError,
  req?: Request,
): {
  status: 502;
  body: {
    error: "ai_unavailable";
    detail: string;
    primaryModel: string;
    fallbackModel: string | null;
    requestId: string | null;
  };
} {
  const rawId = (req as (Request & { id?: unknown }) | undefined)?.id;
  const requestId =
    typeof rawId === "string" ? rawId : typeof rawId === "number" ? String(rawId) : null;
  return {
    status: 502,
    body: {
      error: "ai_unavailable",
      detail: err.message,
      primaryModel: err.primaryModel,
      fallbackModel: err.fallbackModel,
      requestId,
    },
  };
}
