// Tolerant, incremental extraction of known string fields from a partial
// JSON payload streamed from the AI. Used by the streaming chat endpoint to
// emit progressive field updates as tokens arrive — even when the JSON is
// not yet syntactically complete (open string, missing closing brace, etc.).
//
// Returns an object with whatever fields have begun to stream so far. A
// field that has been started but not yet closed will contain the partial
// content received up to the latest character.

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

function extractStringField(raw: string, fieldName: string): string | undefined {
  const re = new RegExp(`"${fieldName}"\\s*:\\s*"`);
  const m = re.exec(raw);
  if (!m) return undefined;
  return readJsonStringContent(raw, m.index + m[0].length).value;
}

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
  return { value: s, closed: false, nextIndex: i };
}

function extractStringArrayField(raw: string, fieldName: string): string[] | undefined {
  const re = new RegExp(`"${fieldName}"\\s*:\\s*\\[`);
  const m = re.exec(raw);
  if (!m) return undefined;
  const result: string[] = [];
  let i = m.index + m[0].length;
  while (i < raw.length) {
    while (i < raw.length && /[\s,]/.test(raw[i]!)) i++;
    if (i >= raw.length) break;
    if (raw[i] === "]") break;
    if (raw[i] !== '"') {
      i++;
      continue;
    }
    const { value, closed, nextIndex } = readJsonStringContent(raw, i + 1);
    result.push(value);
    if (!closed) break;
    i = nextIndex;
  }
  return result;
}
