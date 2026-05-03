// Shared helper for tolerantly parsing AI model responses that should be
// pure JSON but often arrive with markdown code fences, a leading prose
// preamble, trailing commentary, or stray trailing commas. The helper
// strips those wrappers and parses the first balanced JSON object or
// array in the response.
//
// On failure it throws AiJsonParseError. Callers should catch it and
// return a structured 502 response (`{ error: "ai_parse_failed",
// detail }`) instead of letting it bubble into a generic 500.

export class AiJsonParseError extends Error {
  readonly detail: string;
  constructor(detail: string) {
    super(`ai_parse_failed: ${detail}`);
    this.name = "AiJsonParseError";
    this.detail = detail;
  }
}

const FENCE_RE = /^\s*```(?:json|JSON)?\s*\n?([\s\S]*?)\n?```\s*$/;

function stripFences(s: string): string {
  const m = s.match(FENCE_RE);
  return m ? m[1]! : s;
}

// Walk the string and return the first balanced JSON object or array
// substring (whichever opens first), or null if no balanced container
// is found. Aware of double-quoted strings and escape sequences so that
// braces/brackets inside string literals don't throw the depth count off.
function findFirstBalancedContainer(src: string): string | null {
  let firstOpenIdx = -1;
  let openCh: "{" | "[" | null = null;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === "{" || c === "[") {
      firstOpenIdx = i;
      openCh = c;
      break;
    }
  }
  if (firstOpenIdx === -1 || openCh === null) return null;

  const closeCh = openCh === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = firstOpenIdx; i < src.length; i++) {
    const c = src[i]!;
    if (inString) {
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === openCh) depth++;
    else if (c === closeCh) {
      depth--;
      if (depth === 0) return src.slice(firstOpenIdx, i + 1);
    }
  }
  return null;
}

// Strip ", }" or ", ]" sequences (trailing commas inside objects/arrays).
function stripTrailingCommas(s: string): string {
  return s.replace(/,(\s*[}\]])/g, "$1");
}

export function extractJsonFromAiResponse<T = unknown>(raw: unknown): T {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new AiJsonParseError("empty response");
  }
  const trimmed = raw.trim();
  const unfenced = stripFences(trimmed);

  // Cheap fast path: if the content is already clean JSON, parse directly.
  try {
    return JSON.parse(unfenced) as T;
  } catch {
    // fall through to balanced extraction
  }

  const candidate = findFirstBalancedContainer(unfenced);
  if (!candidate) {
    throw new AiJsonParseError("no JSON object or array found in response");
  }
  try {
    return JSON.parse(candidate) as T;
  } catch {
    try {
      return JSON.parse(stripTrailingCommas(candidate)) as T;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "parse error";
      throw new AiJsonParseError(msg);
    }
  }
}
