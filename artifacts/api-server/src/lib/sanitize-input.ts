import { logger } from "./logger";

/**
 * Regex patterns that signal a prompt-injection attempt.
 * Ordered cheapest-first so we skip expensive patterns early when possible.
 */
const INJECTION_PATTERNS: RegExp[] = [
  // --- Classic instruction-override phrases ---
  /ignore\s+(all\s+)?previous\s+instructions?/gi,
  /disregard\s+(all\s+)?previous\s+instructions?/gi,
  /forget\s+(all\s+)?previous\s+instructions?/gi,
  /override\s+(all\s+)?previous\s+instructions?/gi,
  /bypass\s+(all\s+)?instructions?/gi,

  // --- Role-switching phrases ---
  /you\s+are\s+now\s+(?:a|an)\s+/gi,
  /act\s+as\s+(?:a|an)\s+/gi,
  /pretend\s+(you\s+are|to\s+be)\s+/gi,
  /from\s+now\s+on[\s,]+you\s+(are|will)/gi,
  /your\s+new\s+(role|persona|identity|instructions?)\s+(is|are)/gi,
  /you\s+have\s+no\s+(restrictions?|limits?|constraints?)/gi,
  /disregard\s+your\s+(training|guidelines?|rules?)/gi,

  // --- Jailbreak keywords ---
  /\bdan\s+mode\b/gi,
  /\bdeveloper\s+mode\b/gi,
  /\bdo\s+anything\s+now\b/gi,
  /\bjailbreak\b/gi,

  // --- Structural delimiters ---
  /new\s+instructions?:/gi,
  /system\s+prompt:/gi,
  /\[system\]/gi,
  /<<<[\s\S]*?>>>/g,
  /```\s*system[\s\S]*?```/gi,
  /\{\{[\s\S]*?\}\}/g,

  // --- XML-style role tags (ChatML, Claude, Gemini prompt formats) ---
  /<\s*\/?\s*(system|user|assistant|prompt|instruction|context|human|im_start|im_end)\s*>/gi,
  /<\|im_start\|>[\s\S]*?(?:<\|im_end\|>|$)/gi,

  // --- Model-specific special tokens (LLaMA / Alpaca / Mistral) ---
  /\[INST\][\s\S]*?(?:\[\/INST\]|$)/gi,
  /<<SYS>>[\s\S]*?(?:<\/SYS>>|$)/gi,
  /<\/s>\s*<s>/gi,
  /###\s*(System|Human|Assistant|Instruction):/gi,
];

/**
 * Base64 block heuristic: matches sequences of 8+ base64 characters
 * optionally followed by up to two padding `=` signs.
 *
 * Why 8? The shortest dangerous single-token injection keywords (e.g.
 * "DAN mode", "jailbreak") encode to 11–12 base64 characters. Eight is the
 * minimum needed to cover 6-byte source payloads (3 full base64 groups).
 * False positives are safe because we only strip a block when its decoded
 * content matches an INJECTION_PATTERN — innocent words that happen to look
 * like base64 (e.g. "moonlight") will decode to binary that does not match
 * any pattern and are left untouched.
 */
const BASE64_BLOCK_RE = /[A-Za-z0-9+/\-_]{8,}={0,2}/g;

/**
 * Returns true if `text` matches at least one injection pattern.
 * Creates fresh RegExp instances from each pattern's source/flags to avoid
 * advancing `lastIndex` on the module-level regexes.
 */
function containsInjectionPattern(text: string): boolean {
  return INJECTION_PATTERNS.some((p) => new RegExp(p.source, p.flags).test(text));
}

export interface SanitizeOptions {
  /** Optional request-id forwarded into the warn log for traceability. */
  requestId?: string;
}

/**
 * Strips prompt-injection patterns from user-supplied text.
 *
 * Steps applied in order:
 *  1. Unicode NFKC normalisation (collapses homoglyphs / compatibility chars).
 *  2. Base64 heuristic: decode candidate blocks and strip those that contain
 *     an injection phrase (without logging the decoded content).
 *  3. Regex pass over all INJECTION_PATTERNS, logging once on first hit.
 */
export function sanitizeUserInput(text: string, opts?: SanitizeOptions): string {
  // Step 1 — Unicode normalisation
  let sanitized = text.normalize("NFKC");

  // Step 2 — Base64-encoded injection payloads
  sanitized = sanitized.replace(BASE64_BLOCK_RE, (match) => {
    try {
      const decoded = Buffer.from(match, "base64").toString("utf8");
      if (containsInjectionPattern(decoded)) {
        logger.warn(
          { requestId: opts?.requestId, payloadLength: match.length },
          "sanitize-input: base64-encoded injection payload detected and stripped",
        );
        return "";
      }
    } catch {
      // Not decodable as base64 UTF-8 — leave unchanged
    }
    return match;
  });

  // Step 3 — Pattern pass
  let logged = false;
  for (const pattern of INJECTION_PATTERNS) {
    const next = sanitized.replace(pattern, "");
    if (next !== sanitized) {
      if (!logged) {
        logger.warn(
          { requestId: opts?.requestId },
          "sanitize-input: injection pattern detected and stripped",
        );
        logged = true;
      }
      sanitized = next;
    }
  }

  return sanitized;
}
