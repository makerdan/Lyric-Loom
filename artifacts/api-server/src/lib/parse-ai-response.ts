import { z } from "zod";
import { extractJsonFromAiResponse, AiJsonParseError } from "./extract-json";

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
