/**
 * Strict parser for the JSON object the chat AI must return.
 *
 * The AI is instructed to return a JSON object with six specific fields
 * (`songTitle`, `lyrics`, `keywordStyles`, `styleDescription`,
 * `excludeStyles`, `alternativeTitles`). This module:
 *   1. Uses `extractJsonFromAiResponse` to strip markdown fences and prose
 *      preambles from the raw completion string.
 *   2. Validates the extracted object against `ChatOutputSchema` via Zod.
 *
 * On any failure — empty response, non-JSON, missing required fields,
 * lyrics below the minimum length — throws `AiParseError` so the route
 * can return a structured 502 body rather than propagating a generic crash.
 *
 * `AiParseError` is intentionally separate from `AiJsonParseError` (the
 * lower-level extraction failure) so callers can distinguish "the AI returned
 * garbage JSON" from "the AI returned valid JSON but the schema was wrong".
 */
import { z } from "zod";
import { extractJsonFromAiResponse, AiJsonParseError } from "./extract-json";

/**
 * Schema for the AI's chat completion output. Fields are validated for both
 * presence and minimum content quality so a partially-completed or truncated
 * response is caught before it reaches the client.
 */
const ChatOutputSchema = z
  .object({
    songTitle: z.string().min(1, "songTitle must be non-empty"),
    lyrics: z.string().min(300, "lyrics must be at least 300 characters"),
    keywordStyles: z.string().min(1, "keywordStyles must be non-empty"),
    styleDescription: z.string().min(1, "styleDescription must be non-empty"),
    excludeStyles: z.string().max(1000, "excludeStyles must be 1000 characters or fewer"),
    alternativeTitles: z.array(z.string()).optional().default([]),
  })
  .strict();

export type ChatOutput = z.infer<typeof ChatOutputSchema>;

export class AiParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiParseError";
  }
}

/**
 * Parse and validate the raw AI completion string into a `ChatOutput`.
 *
 * Throws `AiParseError` for:
 *   - Empty or whitespace-only response.
 *   - Response that contains no parseable JSON.
 *   - Parsed object that fails the `ChatOutputSchema` constraints.
 */
export function parseAiResponse(raw: string): ChatOutput {
  if (!raw || raw.trim() === "") {
    throw new AiParseError("AI returned an empty response");
  }

  let parsed: unknown;
  try {
    parsed = extractJsonFromAiResponse(raw);
  } catch (err) {
    if (err instanceof AiJsonParseError) {
      throw new AiParseError(`AI returned non-JSON: ${err.detail}`);
    }
    throw new AiParseError(`AI returned non-JSON: ${raw.slice(0, 100)}`);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new AiParseError("AI response is not a JSON object");
  }

  const result = ChatOutputSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")} (${i.message})`).join(", ");
    throw new AiParseError(`AI response schema violation: ${issues}`);
  }

  return result.data;
}
