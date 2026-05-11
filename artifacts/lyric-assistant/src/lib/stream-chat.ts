import type {
  ChatMessage,
  ChatRequestModel,
  ChatAttachment,
  DebugTerm,
} from "@workspace/api-client-react";

export type ChatStreamRequest = {
  message: string;
  history: ChatMessage[];
  model?: ChatRequestModel;
  tone?: string;
  genre?: string;
  language?: string;
  filterCliches?: boolean;
  attachments?: ChatAttachment[];
  draftSessionId?: string;
  songId?: number | null;
  branchId?: number | null;
  parentRecordId?: number | null;
  /** When true, forces fast-model answer mode. When false, forces full edit pipeline. When omitted, server classifies intent. */
  quickAnswer?: boolean;
};

export type ChatStreamDelta = Partial<{
  songTitle: string;
  lyrics: string;
  keywordStyles: string;
  styleDescription: string;
  excludeStyles: string;
  alternativeTitles: string[];
  /** Streaming plain-text answer for question-mode responses. Accumulates the full text so far. */
  answerText: string;
}>;

export type StreamedChatResponse = {
  songTitle: string;
  lyrics: string;
  keywordStyles: string;
  styleDescription: string;
  excludeStyles: string;
  alternativeTitles?: string[];
  debugTerms?: DebugTerm[];
  generationRecordId?: number | null;
  /** Set when the server transparently swapped to a backup model
   *  because the user's chosen model failed or returned nothing. */
  fallbackModel?: string;
  /** "answer" when the message was classified as a question; "edit" for the full generation pipeline. */
  responseType?: "answer" | "edit";
  /** Plain-text conversational answer; only present when responseType === "answer". */
  answerText?: string;
};

export type ChatStreamCallbacks = {
  onDelta?: (delta: ChatStreamDelta) => void;
  onDone?: (final: StreamedChatResponse) => void;
  onError?: (message: string) => void;
  /** Called once the initial 200 response arrives with the server's
   *  `RateLimit-Remaining` and `RateLimit-Limit` header values. */
  onRateLimitInfo?: (remaining: number, limit: number) => void;
};

export type ChatStreamHandle = {
  /** Resolves once the stream is fully consumed (done or error). */
  done: Promise<void>;
};

export class ChatStreamError extends Error {
  readonly status: number | null;
  readonly body: unknown;
  constructor(message: string, status: number | null, body: unknown) {
    super(message);
    this.name = "ChatStreamError";
    this.status = status;
    this.body = body;
  }
}

const DEFAULT_URL = "/api/chat/stream";

/**
 * POST to the streaming chat endpoint and dispatch SSE events to the
 * supplied callbacks. The promise resolves once the stream finishes
 * (whether via `done`, `error`, or client-initiated abort).
 *
 * Pass an `AbortSignal` to cancel mid-stream. Aborting closes the upstream
 * request immediately; the server will stop the AI request as well.
 */
export async function streamChatMessage(
  body: ChatStreamRequest,
  callbacks: ChatStreamCallbacks,
  options: { signal?: AbortSignal; getAuthToken?: () => Promise<string | null> } = {},
): Promise<void> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
  };
  if (options.getAuthToken) {
    try {
      const token = await options.getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
    } catch {
      // ignore — fall back to cookie auth
    }
  }

  let response: Response;
  try {
    response = await fetch(DEFAULT_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      credentials: "include",
      signal: options.signal,
    });
  } catch (err) {
    if (options.signal?.aborted) return;
    throw new ChatStreamError(err instanceof Error ? err.message : "Network error", null, null);
  }

  if (!response.ok) {
    let parsed: unknown = null;
    let text = "";
    try {
      text = await response.text();
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    if (response.status === 429) {
      const { RateLimitedError } = await import("./rate-limit-error");
      const body = (parsed ?? {}) as { retryAfterSeconds?: unknown; limit?: unknown };
      const headerSeconds = Number(response.headers.get("Retry-After"));
      const seconds =
        typeof body.retryAfterSeconds === "number" && body.retryAfterSeconds > 0
          ? Math.ceil(body.retryAfterSeconds)
          : Number.isFinite(headerSeconds) && headerSeconds > 0
            ? Math.ceil(headerSeconds)
            : 60;
      const limit = typeof body.limit === "number" ? body.limit : undefined;
      throw new RateLimitedError(seconds, limit);
    }
    const parsedObj =
      parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
    const message =
      (parsedObj && "error" in parsedObj
        ? String(parsedObj.error)
        : parsedObj && "message" in parsedObj
          ? String(parsedObj.message)
          : null) ?? `HTTP ${response.status}`;
    throw new ChatStreamError(message, response.status, parsed);
  }

  if (!response.body) {
    throw new ChatStreamError("Streaming not supported in this environment.", null, null);
  }

  // Report remaining quota from the rate-limit headers on the initial 200 response.
  const rlRem = Number(response.headers.get("RateLimit-Remaining"));
  const rlLim = Number(response.headers.get("RateLimit-Limit"));
  if (Number.isFinite(rlRem) && Number.isFinite(rlLim) && rlLim > 0) {
    callbacks.onRateLimitInfo?.(rlRem, rlLim);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (err) {
        if (options.signal?.aborted) return;
        throw err;
      }
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });

      // Parse complete SSE events (separated by blank lines).
      let sepIdx: number;
      while ((sepIdx = buffer.indexOf("\n\n")) !== -1) {
        const rawEvent = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);
        const { event, data } = parseSseEvent(rawEvent);
        if (!event || !data) continue;
        if (event === "delta") {
          try {
            callbacks.onDelta?.(JSON.parse(data) as ChatStreamDelta);
          } catch {
            // skip malformed delta
          }
        } else if (event === "done") {
          try {
            callbacks.onDone?.(JSON.parse(data) as StreamedChatResponse);
          } catch {
            callbacks.onError?.("Malformed completion payload");
          }
          return;
        } else if (event === "error") {
          let msg = "Generation failed";
          try {
            const parsed = JSON.parse(data) as { error?: string };
            if (parsed?.error) msg = parsed.error;
          } catch {
            msg = data;
          }
          callbacks.onError?.(msg);
          return;
        }
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }
}

function parseSseEvent(raw: string): { event: string | null; data: string | null } {
  let event: string | null = null;
  const dataLines: string[] = [];
  for (const line of raw.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const field = line.slice(0, colonIdx);
    const value = line.slice(colonIdx + 1).replace(/^ /, "");
    if (field === "event") event = value;
    else if (field === "data") dataLines.push(value);
  }
  return { event, data: dataLines.length > 0 ? dataLines.join("\n") : null };
}
