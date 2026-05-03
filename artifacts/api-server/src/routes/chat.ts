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
} from "../lib/ai-call";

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
    const prep = await prepareChatRequest(req.userId, req.body as ChatRequestBody);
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

    let upstreamAbort: AbortController | null = new AbortController();
    let clientClosed = false;
    let streamFinished = false;
    const onClose = () => {
      clientClosed = true;
      try {
        upstreamAbort?.abort();
      } catch {}
    };
    req.on("close", onClose);

    let raw = "";
    let lastEmitted: Record<string, string | string[]> = {};
    try {
      const stream = await p.aiClient.chat.completions.create(
        {
          model: p.selectedModel,
          max_completion_tokens: getTokenCap(p.selectedModel, "chat"),
          ...buildJsonResponseFormat(p.useCompatMode),
          messages: p.messages as unknown as Parameters<
            typeof p.aiClient.chat.completions.create
          >[0]["messages"],
          stream: true,
        },
        { signal: upstreamAbort.signal },
      );

      for await (const chunk of stream as AsyncIterable<{
        choices?: Array<{ delta?: { content?: string | null } }>;
      }>) {
        if (clientClosed) break;
        const piece = chunk.choices?.[0]?.delta?.content;
        if (!piece) continue;
        raw += piece;
        const partial = parsePartialChatJson(raw);
        // Only emit fields that have changed since last emit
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
          output.lyrics = await refineLyrics(
            output.lyrics,
            songContext,
            p.aiClient,
            p.selectedModel,
          );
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
          model: p.selectedModel,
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

      sendEvent("done", { ...output, debugTerms, generationRecordId });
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
