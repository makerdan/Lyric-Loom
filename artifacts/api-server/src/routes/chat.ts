import { Router } from "express";
import { db } from "@workspace/db";
import { generationRecords } from "@workspace/db";
import { SendChatMessageBody } from "@workspace/api-zod";
import { validateBody } from "../middleware/validate";
import { parseAiResponse, AiParseError } from "../lib/parse-ai-response";
import { requireAuth } from "../middleware/requireAuth";
import { aiRateLimit } from "../middleware/aiRateLimit";
import { planGate, refundQuotaIfConsumed } from "../middleware/planGate";
import { getTokenCap } from "../lib/config";
import { refineLyrics } from "../lib/refine-lyrics";
import { logger } from "../lib/logger";
import { prepareChatRequest, type ChatRequestBody } from "../lib/prepare-chat-request";
import { parsePartialChatJson } from "../lib/parse-partial-chat-json";
import {
  runAiCompletion,
  AiUnavailableError,
  aiUnavailableResponse,
  applyFallbackHeader,
  FALLBACK_MODEL,
  FALLBACK_PROVIDER,
} from "../lib/ai-call";
import { canAttempt, recordSuccess, recordFailure } from "../lib/ai-circuit-breaker";
import { modelProvider } from "@workspace/shared-config";
import { resolveAiClient } from "../lib/byok-resolver";

/** Fast model used for conversational question answers. */
const QUESTION_FAST_MODEL = "gpt-4.1-nano";

// Maximum number of history messages forwarded to the AI (user + assistant
// pairs).  Acts as a server-side safety net in addition to the identical cap
// applied by the frontend before sending.  Must stay in sync with
// MAX_HISTORY_MESSAGES in artifacts/lyric-assistant/src/pages/chat.tsx.
const MAX_HISTORY_MESSAGES = 20;

/** System prompt for question-answer mode — intentionally lightweight. */
const QUESTION_SYSTEM_PROMPT =
  "You are a helpful music creation assistant for Lyric Loom. Answer the user's question directly and concisely. Focus on practical, actionable advice about songwriting, lyrics, musical style, song structure, or Suno. Keep answers under 300 words.";

/** Heuristic intent classifier — returns "question" for messages that are clearly
 *  asking something rather than commanding a lyric edit. Fast and cheap: no AI call. */
function classifyIntent(message: string): "question" | "edit" {
  const m = message.trim().toLowerCase();
  if (m.endsWith("?")) return "question";
  const questionStarters = [
    "how ",
    "what ",
    "why ",
    "when ",
    "where ",
    "who ",
    "which ",
    "can you explain",
    "could you explain",
    "tell me",
    "explain ",
    "does ",
    "do ",
    "is ",
    "are ",
    "will ",
    "would ",
    "should ",
    "what's ",
    "how's ",
  ];
  for (const q of questionStarters) {
    if (m.startsWith(q)) return "question";
  }
  return "edit";
}

const router = Router();

router.use(requireAuth);

function buildJsonResponseFormat(useCompatMode: boolean) {
  return useCompatMode
    ? { response_format: { type: "json_object" as const } }
    : {
        response_format: {
          type: "json_schema" as const,
          json_schema: {
            name: "song_response",
            strict: true,
            schema: {
              type: "object",
              properties: {
                songTitle: { type: "string" },
                lyrics: { type: "string" },
                keywordStyles: { type: "string" },
                styleDescription: { type: "string" },
                excludeStyles: { type: "string" },
                alternativeTitles: {
                  type: "array",
                  items: { type: "string" },
                },
              },
              required: [
                "songTitle",
                "lyrics",
                "keywordStyles",
                "styleDescription",
                "excludeStyles",
                "alternativeTitles",
              ],
              additionalProperties: false,
            },
          },
        },
      };
}

router.post(
  "/chat",
  aiRateLimit,
  validateBody(SendChatMessageBody),
  planGate({ feature: "chat", modelField: "model" }),
  async (req, res) => {
    const result = await prepareChatRequest(req.userId, req.body as ChatRequestBody);
    if (!("ok" in result)) {
      // BYOK / model-resolution / pre-flight failures happen AFTER planGate
      // has already charged quota. Refund so the user isn't billed for a
      // request that never reached the AI.
      await refundQuotaIfConsumed(req, {
        route: "chat",
        reason: "prepare_request_failed",
      });
      res.status(result.status).json(result.body);
      return;
    }
    const p = result.prepared;

    let raw: string;
    let activeClient = p.aiClient;
    let activeModel: string = p.selectedModel;
    let usedFallback = false;
    try {
      const out = await runAiCompletion<string>({
        userId: req.userId,
        primaryModel: p.selectedModel,
        primaryClient: p.aiClient,
        primaryUseCompatMode: p.useCompatMode,
        label: "chat",
        makeRequest: async ({ client, model, useCompatMode: compat }) => {
          const completion = await client.chat.completions.create({
            model,
            max_completion_tokens: getTokenCap(p.selectedModel, "chat"),
            ...buildJsonResponseFormat(compat),
            messages: p.messages as unknown as Parameters<
              typeof client.chat.completions.create
            >[0]["messages"],
          });
          return completion.choices[0]?.message?.content ?? "";
        },
      });
      raw = out.result;
      activeModel = out.modelUsed;
      usedFallback = out.usedFallback;
      if (usedFallback) {
        // Refine + any subsequent calls in this request need to use the
        // fallback client too so we don't immediately retrip the primary.
        const { resolveAiClient } = await import("../lib/byok-resolver");
        const resolved = await resolveAiClient({ userId: req.userId, model: activeModel });
        activeClient = resolved.client;
      }
    } catch (err) {
      if (err instanceof AiUnavailableError) {
        await refundQuotaIfConsumed(req, { route: "chat", reason: "ai_unavailable" });
        const { status, body } = aiUnavailableResponse(err, req);
        res.status(status).json(body);
        return;
      }
      await refundQuotaIfConsumed(req, { route: "chat", reason: "ai_call_failed" });
      const msg = err instanceof Error ? err.message : "AI request failed";
      res.status(500).json({ error: msg });
      return;
    }
    applyFallbackHeader(res, activeModel, usedFallback);

    try {
      const output = parseAiResponse(raw);

      if (output.lyrics && p.filterCliches) {
        const songContext = [
          p.genreDisplay ? `Genre: ${p.genreDisplay}` : null,
          p.toneDisplay ? `Tone: ${p.toneDisplay}` : null,
          output.styleDescription ? `Style: ${output.styleDescription.slice(0, 300)}` : null,
        ]
          .filter(Boolean)
          .join("\n");

        try {
          output.lyrics = await refineLyrics(output.lyrics, songContext, activeClient, activeModel);
        } catch (refineErr) {
          logger.warn({ err: refineErr }, "refineLyrics failed — using original lyrics");
        }
      }

      const debugTerms = p.relevantTerms.map((t) => ({
        id: t.id,
        keyword: t.keyword,
        category: t.category,
        tier: t.tier,
        elementType: t.element_type,
      }));

      const body = p.body;
      const [inserted] = await db
        .insert(generationRecords)
        .values({
          userId: req.userId,
          draftSessionId: body.draftSessionId ?? null,
          songId: body.songId ?? null,
          branchId: body.branchId ?? null,
          snapshotId: null,
          parentRecordId: body.parentRecordId ?? null,
          prompt: p.message,
          model: activeModel,
          settings: {
            tone: p.toneDisplay,
            genre: p.genreDisplay,
            language: p.language,
            responseLength: p.length,
            emojiInLyrics: p.emojiInLyrics,
            genreWeighting: p.useGenreWeighting,
            filterCliches: p.filterCliches,
            defaultInstrumental: p.defaultInstrumental,
          },
          retrievedTerms: debugTerms,
          response: {
            songTitle: output.songTitle,
            lyrics: output.lyrics,
            keywordStyles: output.keywordStyles,
            styleDescription: output.styleDescription,
            excludeStyles: output.excludeStyles ?? "",
            alternativeTitles: output.alternativeTitles,
          },
        })
        .returning({ id: generationRecords.id });
      const generationRecordId = inserted?.id ?? null;
      if (generationRecordId == null) {
        logger.error("generation_record insert returned no id");
        res.status(500).json({ error: "Failed to persist generation record" });
        return;
      }

      res.json({
        ...output,
        debugTerms,
        generationRecordId,
        ...(usedFallback ? { fallbackModel: activeModel } : {}),
      });
    } catch (err) {
      await refundQuotaIfConsumed(req, {
        route: "chat",
        reason: err instanceof AiParseError ? "ai_parse_failed" : "post_processing_failed",
      });
      if (err instanceof AiParseError) {
        res.status(500).json({ error: err.message });
      } else {
        res.status(500).json({ error: "Failed to parse AI response" });
      }
    }
  },
);

router.post(
  "/chat/stream",
  aiRateLimit,
  validateBody(SendChatMessageBody),
  planGate({ feature: "chat", modelField: "model" }),
  async (req, res) => {
    const body = req.body as ChatRequestBody;

    // ── Classify intent BEFORE the heavy pipeline ────────────────────────────
    // quickAnswer === true  → always fast answer mode (bypass prepareChatRequest)
    // quickAnswer === false → always full edit pipeline
    // quickAnswer undefined → auto-classify via heuristic
    const isQuestionMode =
      body.quickAnswer === true ||
      (body.quickAnswer !== false && classifyIntent(body.message) === "question");

    if (isQuestionMode) {
      // Fast answer path — never calls prepareChatRequest, so BYOK errors from
      // the user's selected model cannot block a conversational question.
      res.status(200);
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      const sendQEvent = (event: string, data: unknown) => {
        try {
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        } catch {}
      };

      const qKeepalive = setInterval(() => {
        try {
          res.write(": ping\n\n");
        } catch {
          clearInterval(qKeepalive);
        }
      }, 15_000);

      let qAbort: AbortController | null = new AbortController();
      let qClientClosed = false;
      const onQClose = () => {
        qClientClosed = true;
        clearInterval(qKeepalive);
        try {
          qAbort?.abort();
        } catch {}
      };
      req.on("close", onQClose);

      let questionAnswered = false;
      try {
        const { client: qClient } = await resolveAiClient({
          userId: req.userId,
          model: QUESTION_FAST_MODEL,
        });
        let answerText = "";
        const qStream = await qClient.chat.completions.create(
          {
            model: QUESTION_FAST_MODEL,
            max_completion_tokens: 600,
            messages: [
              { role: "system", content: QUESTION_SYSTEM_PROMPT },
              ...body.history.slice(-MAX_HISTORY_MESSAGES),
              { role: "user", content: body.message },
            ],
            stream: true,
          },
          { signal: qAbort!.signal },
        );

        for await (const chunk of qStream as AsyncIterable<{
          choices?: Array<{ delta?: { content?: string | null } }>;
        }>) {
          if (qClientClosed) break;
          const piece = chunk.choices?.[0]?.delta?.content;
          if (!piece) continue;
          answerText += piece;
          sendQEvent("delta", { answerText });
        }

        if (qClientClosed) {
          await refundQuotaIfConsumed(req, {
            route: "chat/stream",
            reason: "client_cancelled",
          });
        } else {
          sendQEvent("done", { responseType: "answer", answerText });
          questionAnswered = true;
        }
      } catch (qErr) {
        if (qClientClosed) {
          await refundQuotaIfConsumed(req, {
            route: "chat/stream",
            reason: "client_cancelled",
          });
        } else if (!questionAnswered) {
          await refundQuotaIfConsumed(req, {
            route: "chat/stream",
            reason: "ai_stream_failed",
          });
          const msg = qErr instanceof Error ? qErr.message : "Failed to answer question";
          sendQEvent("error", { error: msg });
        }
      } finally {
        clearInterval(qKeepalive);
        req.off("close", onQClose);
        qAbort = null;
        try {
          res.end();
        } catch {}
      }
      return;
    }
    // ── End question path — edit/full-pipeline path follows ──────────────────

    const prep = await prepareChatRequest(req.userId, body);
    if (!("ok" in prep)) {
      await refundQuotaIfConsumed(req, {
        route: "chat/stream",
        reason: "prepare_request_failed",
      });
      res.status(prep.status).json(prep.body);
      return;
    }
    const p = prep.prepared;

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {
        // socket likely closed
      }
    };

    // Keepalive: emit an SSE comment every 15 s so proxies and browsers
    // don't drop the connection during long model thinking phases.
    const keepalive = setInterval(() => {
      try {
        res.write(": ping\n\n");
      } catch {
        clearInterval(keepalive);
      }
    }, 15_000);

    let upstreamAbort: AbortController | null = new AbortController();
    let clientClosed = false;
    let streamFinished = false;
    const onClose = () => {
      clientClosed = true;
      clearInterval(keepalive);
      try {
        upstreamAbort?.abort();
      } catch {}
    };
    req.on("close", onClose);

    let raw = "";
    let lastEmitted: Record<string, string | string[]> = {};
    let deltasEmitted = 0;
    let activeModel = p.selectedModel;
    let activeClient = p.aiClient;
    let usedFallback = false;
    const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

    /**
     * Run one streaming attempt against `client`/`model`. Appends to `raw`
     * and emits SSE `delta` events. Returns when the stream completes
     * normally; throws on upstream/transport errors so the caller can
     * decide whether to fall back.
     */
    const runStreamAttempt = async (
      client: typeof p.aiClient,
      model: string,
      useCompatMode: boolean,
    ): Promise<void> => {
      const stream = await client.chat.completions.create(
        {
          model,
          max_completion_tokens: getTokenCap(model, "chat"),
          ...buildJsonResponseFormat(useCompatMode),
          messages: p.messages as unknown as Parameters<
            typeof client.chat.completions.create
          >[0]["messages"],
          stream: true,
        },
        { signal: upstreamAbort!.signal },
      );

      for await (const chunk of stream as AsyncIterable<{
        choices?: Array<{ delta?: { content?: string | null } }>;
      }>) {
        if (clientClosed) break;
        const piece = chunk.choices?.[0]?.delta?.content;
        if (!piece) continue;
        raw += piece;
        const partial = parsePartialChatJson(raw);
        const diff: Record<string, string | string[]> = {};
        for (const [k, v] of Object.entries(partial)) {
          if (v === undefined) continue;
          const prev = lastEmitted[k];
          if (Array.isArray(v)) {
            if (
              !Array.isArray(prev) ||
              prev.length !== v.length ||
              prev.some((x, i) => x !== v[i])
            ) {
              diff[k] = v;
              lastEmitted[k] = [...v];
            }
          } else if (prev !== v) {
            diff[k] = v;
            lastEmitted[k] = v;
          }
        }
        if (Object.keys(diff).length > 0) {
          sendEvent("delta", diff);
          deltasEmitted++;
        }
      }
    };

    /**
     * Resolve and switch to the universal fallback model. Resets `raw`
     * and `lastEmitted` so the fallback attempt re-streams cleanly.
     * Returns `true` when the swap succeeded, `false` when the fallback
     * is unreachable (e.g. POE_API_KEY not configured).
     */
    const switchToFallback = async (): Promise<boolean> => {
      if (activeModel === FALLBACK_MODEL) return false;
      if (!canAttempt(FALLBACK_PROVIDER)) {
        logger.error(
          { primaryModel: p.selectedModel, fallbackModel: FALLBACK_MODEL },
          "chat/stream: fallback breaker open; cannot retry",
        );
        return false;
      }
      try {
        const resolved = await resolveAiClient({ userId: req.userId, model: FALLBACK_MODEL });
        activeClient = resolved.client;
        activeModel = FALLBACK_MODEL;
        usedFallback = true;
        raw = "";
        lastEmitted = {};
        deltasEmitted = 0;
        // Replace abort controller — the old one may have been aborted.
        upstreamAbort = new AbortController();
        if (clientClosed) {
          try {
            upstreamAbort.abort();
          } catch {}
        }
        return true;
      } catch (resolveErr) {
        logger.error(
          { err: errMsg(resolveErr), primaryModel: p.selectedModel },
          "chat/stream: failed to resolve fallback client",
        );
        return false;
      }
    };

    try {
      const primaryProvider = modelProvider(p.selectedModel) ?? "openai";
      const breakerOpen = !canAttempt(primaryProvider);
      let primaryError: unknown = null;

      if (breakerOpen) {
        logger.warn(
          { primaryModel: p.selectedModel, provider: primaryProvider },
          "chat/stream: primary breaker open; going straight to fallback",
        );
        primaryError = new Error(`circuit breaker open for ${primaryProvider}`);
      } else {
        try {
          await runStreamAttempt(activeClient, activeModel, p.useCompatMode);
          recordSuccess(primaryProvider);
        } catch (err) {
          if (clientClosed) throw err;
          primaryError = err;
          recordFailure(primaryProvider);
          logger.warn(
            {
              primaryModel: p.selectedModel,
              provider: primaryProvider,
              deltasEmitted,
              err: errMsg(err),
            },
            "chat/stream: primary stream failed; will attempt fallback",
          );
        }
      }

      // After the primary attempt: decide whether to fall back. We can
      // ONLY fall back when no usable deltas have been streamed yet —
      // once the client has rendered partial output we can't safely
      // switch the song mid-stream.
      const primaryFailed = primaryError !== null;
      const primaryEmpty = !primaryFailed && raw.trim() === "";
      const shouldFallback = (primaryFailed || primaryEmpty) && deltasEmitted === 0;

      if (shouldFallback) {
        const swapped = await switchToFallback();
        if (!swapped) {
          // Surface the original failure (or "empty response") rather
          // than masking it with a fallback error.
          if (primaryFailed) throw primaryError;
          throw new AiParseError("AI returned an empty response");
        }
        try {
          await runStreamAttempt(activeClient, activeModel, true);
          recordSuccess(FALLBACK_PROVIDER);
        } catch (fallbackErr) {
          if (clientClosed) throw fallbackErr;
          recordFailure(FALLBACK_PROVIDER);
          logger.error(
            {
              primaryModel: p.selectedModel,
              fallbackModel: FALLBACK_MODEL,
              primaryErr: errMsg(primaryError),
              fallbackErr: errMsg(fallbackErr),
            },
            "chat/stream: fallback stream also failed",
          );
          throw new AiUnavailableError({
            primaryModel: p.selectedModel,
            fallbackModel: FALLBACK_MODEL,
            primaryError,
            fallbackError: fallbackErr,
            detail: "AI provider is unavailable. Please try again shortly.",
          });
        }

        // Even after a successful fallback attempt, the response may
        // still be empty — surface that as a clear parse error rather
        // than a generic "failed to generate".
        if (raw.trim() === "") {
          throw new AiParseError("AI returned an empty response");
        }
      }
    } catch (err) {
      if (clientClosed) {
        // Client cancelled mid-stream — refund the pre-charged quota since
        // the user never received a usable response, then silently end.
        await refundQuotaIfConsumed(req, {
          route: "chat/stream",
          reason: "client_cancelled",
        });
        try {
          res.end();
        } catch {}
        return;
      }
      if (err instanceof AiUnavailableError) {
        await refundQuotaIfConsumed(req, {
          route: "chat/stream",
          reason: "ai_unavailable",
        });
        const { body } = aiUnavailableResponse(err, req);
        sendEvent("error", body);
        try {
          res.end();
        } catch {}
        return;
      }
      if (err instanceof AiParseError) {
        await refundQuotaIfConsumed(req, {
          route: "chat/stream",
          reason: "ai_parse_failed",
        });
        sendEvent("error", { error: err.message });
        try {
          res.end();
        } catch {}
        return;
      }
      await refundQuotaIfConsumed(req, {
        route: "chat/stream",
        reason: "ai_stream_failed",
      });
      const msg = err instanceof Error ? err.message : "AI request failed";
      sendEvent("error", { error: msg });
      try {
        res.end();
      } catch {}
      return;
    } finally {
      streamFinished = true;
      clearInterval(keepalive);
      req.off("close", onClose);
      upstreamAbort = null;
    }

    if (clientClosed) {
      try {
        res.end();
      } catch {}
      return;
    }

    void streamFinished; // touch to satisfy lint
    // NOTE: cannot setHeader() here — flushHeaders() already sent them.
    // Fallback information is surfaced via the SSE `done` event payload.
    try {
      const output = parseAiResponse(raw);

      if (output.lyrics && p.filterCliches) {
        const songContext = [
          p.genreDisplay ? `Genre: ${p.genreDisplay}` : null,
          p.toneDisplay ? `Tone: ${p.toneDisplay}` : null,
          output.styleDescription ? `Style: ${output.styleDescription.slice(0, 300)}` : null,
        ]
          .filter(Boolean)
          .join("\n");
        try {
          output.lyrics = await refineLyrics(output.lyrics, songContext, activeClient, activeModel);
        } catch (refineErr) {
          logger.warn({ err: refineErr }, "refineLyrics failed — using original lyrics");
        }
      }

      const debugTerms = p.relevantTerms.map((t) => ({
        id: t.id,
        keyword: t.keyword,
        category: t.category,
        tier: t.tier,
        elementType: t.element_type,
      }));

      const body = p.body;
      const [inserted] = await db
        .insert(generationRecords)
        .values({
          userId: req.userId,
          draftSessionId: body.draftSessionId ?? null,
          songId: body.songId ?? null,
          branchId: body.branchId ?? null,
          snapshotId: null,
          parentRecordId: body.parentRecordId ?? null,
          prompt: p.message,
          model: activeModel,
          settings: {
            tone: p.toneDisplay,
            genre: p.genreDisplay,
            language: p.language,
            responseLength: p.length,
            emojiInLyrics: p.emojiInLyrics,
            genreWeighting: p.useGenreWeighting,
            filterCliches: p.filterCliches,
            defaultInstrumental: p.defaultInstrumental,
          },
          retrievedTerms: debugTerms,
          response: {
            songTitle: output.songTitle,
            lyrics: output.lyrics,
            keywordStyles: output.keywordStyles,
            styleDescription: output.styleDescription,
            excludeStyles: output.excludeStyles ?? "",
            alternativeTitles: output.alternativeTitles,
          },
        })
        .returning({ id: generationRecords.id });
      const generationRecordId = inserted?.id ?? null;

      sendEvent("done", {
        ...output,
        debugTerms,
        generationRecordId,
        ...(usedFallback ? { fallbackModel: activeModel } : {}),
      });
    } catch (err) {
      await refundQuotaIfConsumed(req, {
        route: "chat/stream",
        reason: err instanceof AiParseError ? "ai_parse_failed" : "post_processing_failed",
      });
      const msg =
        err instanceof AiParseError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to parse AI response";
      sendEvent("error", { error: msg });
    } finally {
      try {
        res.end();
      } catch {}
    }
  },
);

export default router;
