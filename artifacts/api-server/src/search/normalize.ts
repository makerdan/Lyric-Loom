/**
 * Normalizes a raw search query for consistent storage and matching.
 *
 * Rules applied to the plain-text portions of the query:
 *  - Trim leading/trailing whitespace
 *  - Collapse internal whitespace runs to a single space
 *  - Lowercase
 *  - Strip diacritics via Unicode NFKD decomposition + combining-mark removal
 *
 * Preserved verbatim (not lowercased, not diacritic-stripped):
 *  - Bracket tokens:  [Verse], [Chorus], [Bridge], etc.
 *  - Double-quoted strings: "hello world"
 */
export function normalizeQuery(raw: string): string {
  if (!raw) return "";

  type Segment = { kind: "plain" | "bracket" | "quoted"; text: string };
  const segments: Segment[] = [];
  let remaining = raw;

  while (remaining.length > 0) {
    const bracketIdx = remaining.indexOf("[");
    const quoteIdx = remaining.indexOf('"');

    const nextSpecial =
      bracketIdx === -1 && quoteIdx === -1
        ? -1
        : bracketIdx === -1
          ? quoteIdx
          : quoteIdx === -1
            ? bracketIdx
            : Math.min(bracketIdx, quoteIdx);

    if (nextSpecial === -1) {
      segments.push({ kind: "plain", text: remaining });
      break;
    }

    if (nextSpecial > 0) {
      segments.push({ kind: "plain", text: remaining.slice(0, nextSpecial) });
      remaining = remaining.slice(nextSpecial);
      continue;
    }

    if (remaining[0] === "[") {
      const close = remaining.indexOf("]");
      if (close === -1) {
        segments.push({ kind: "plain", text: remaining });
        break;
      }
      segments.push({ kind: "bracket", text: remaining.slice(0, close + 1) });
      remaining = remaining.slice(close + 1);
    } else {
      const close = remaining.indexOf('"', 1);
      if (close === -1) {
        segments.push({ kind: "plain", text: remaining });
        break;
      }
      segments.push({ kind: "quoted", text: remaining.slice(0, close + 1) });
      remaining = remaining.slice(close + 1);
    }
  }

  const normalizedParts = segments.map((seg) => {
    if (seg.kind !== "plain") return seg.text;
    return seg.text
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ");
  });

  return normalizedParts.join("").trim();
}
