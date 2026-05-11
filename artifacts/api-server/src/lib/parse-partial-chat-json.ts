// Tolerant, incremental extraction of known string fields from a partial
// JSON payload streamed from the AI. Used by the streaming chat endpoint to
// emit progressive field updates as tokens arrive — even when the JSON is
// not yet syntactically complete (open string, missing closing brace, etc.).
//
// Returns an object with whatever fields have begun to stream so far. A
// field that has been started but not yet closed will contain the partial
// content received up to the latest character.
//
// Design notes:
//   - We do NOT use JSON.parse because the payload is intentionally incomplete
//     during streaming. Instead each field is extracted independently via a
//     regex that finds the opening quote, then `readJsonStringContent` reads
//     characters one at a time to handle escape sequences correctly.
//   - Only the six known field names are extracted; any other keys the AI
//     returns are silently ignored to avoid bloating the SSE stream.
//   - `alternativeTitles` uses a separate array-aware extractor because the
//     standard string extractor expects a single quoted value, not `[...]`.

const KNOWN_STRING_FIELDS = [
  "songTitle",
  "lyrics",
  "keywordStyles",
  "styleDescription",
  "excludeStyles",
] as const;

export type KnownChatStringField = (typeof KNOWN_STRING_FIELDS)[number];

export type PartialChatFields = {
  [K in KnownChatStringField]?: string;
} & {
  alternativeTitles?: string[];
};

/**
 * Extract all known fields from `raw` (a potentially-incomplete JSON string).
 * Fields that have not yet started streaming are absent from the result;
 * fields in progress are present with their partial content.
 */
export function parsePartialChatJson(raw: string): PartialChatFields {
  const out: PartialChatFields = {};
  for (const field of KNOWN_STRING_FIELDS) {
    const value = extractStringField(raw, field);
    if (value !== undefined) out[field] = value;
  }
  const alts = extractStringArrayField(raw, "alternativeTitles");
  if (alts !== undefined) out.alternativeTitles = alts;
  return out;
}

/**
 * Finds the JSON key `"<fieldName>":` in `raw` and reads the string value
 * that follows. Returns undefined if the key has not appeared yet.
 */
function extractStringField(raw: string, fieldName: string): string | undefined {
  const re = new RegExp(`"${fieldName}"\\s*:\\s*"`);
  const m = re.exec(raw);
  if (!m) return undefined;
  // m.index + m[0].length points to the first character inside the opening quote.
  return readJsonStringContent(raw, m.index + m[0].length).value;
}

/**
 * Character-by-character JSON string reader that handles all standard escape
 * sequences. Starts at `start` (the index immediately after the opening `"`).
 *
 * Returns:
 *   value     — content accumulated so far (decoded, without surrounding quotes)
 *   closed    — true if the closing `"` was found; false for a still-open string
 *   nextIndex — index of the character immediately after the closing `"` (or the
 *               end of input when closed=false)
 *
 * Callers can use `closed=false` to decide whether a field is complete or still
 * streaming — the UI renders partial content either way.
 */
function readJsonStringContent(
  raw: string,
  start: number,
): { value: string; closed: boolean; nextIndex: number } {
  let s = "";
  let escape = false;
  let i = start;
  for (; i < raw.length; i++) {
    const c = raw[i]!;
    if (escape) {
      switch (c) {
        case "n":
          s += "\n";
          break;
        case "t":
          s += "\t";
          break;
        case "r":
          s += "\r";
          break;
        case '"':
          s += '"';
          break;
        case "\\":
          s += "\\";
          break;
        case "/":
          s += "/";
          break;
        case "b":
          s += "\b";
          break;
        case "f":
          s += "\f";
          break;
        case "u": {
          // Unicode escape: consume the next 4 hex digits if available;
          // silently skip if the stream cut off mid-escape.
          const hex = raw.slice(i + 1, i + 5);
          if (hex.length === 4 && /^[0-9a-fA-F]{4}$/.test(hex)) {
            s += String.fromCharCode(parseInt(hex, 16));
            i += 4;
          }
          break;
        }
        default:
          s += c;
      }
      escape = false;
      continue;
    }
    if (c === "\\") {
      escape = true;
      continue;
    }
    if (c === '"') {
      return { value: s, closed: true, nextIndex: i + 1 };
    }
    s += c;
  }
  // Reached end of input without finding a closing quote — string is still streaming.
  return { value: s, closed: false, nextIndex: i };
}

/**
 * Finds a JSON array field (`"<fieldName>": [...]`) in `raw` and extracts
 * as many string elements as have been fully received. Partially-streamed
 * elements (open string, no closing quote) are included with their partial
 * content then the iteration stops — no further elements can be safe to read.
 *
 * Returns undefined if the field key has not appeared yet.
 */
function extractStringArrayField(raw: string, fieldName: string): string[] | undefined {
  const re = new RegExp(`"${fieldName}"\\s*:\\s*\\[`);
  const m = re.exec(raw);
  if (!m) return undefined;
  const result: string[] = [];
  let i = m.index + m[0].length;
  while (i < raw.length) {
    // Skip whitespace and commas between array elements.
    while (i < raw.length && /[\s,]/.test(raw[i]!)) i++;
    if (i >= raw.length) break;
    if (raw[i] === "]") break; // closing bracket — array complete
    if (raw[i] !== '"') {
      // Unexpected character (e.g. a number or null); skip it.
      i++;
      continue;
    }
    const { value, closed, nextIndex } = readJsonStringContent(raw, i + 1);
    result.push(value);
    // Stop after a partial element — nothing beyond an open string is reliable.
    if (!closed) break;
    i = nextIndex;
  }
  return result;
}
