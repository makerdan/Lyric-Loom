export interface StemResult {
  base: string;
  suffix: string;
}

/**
 * Irregular verb/noun forms that cannot be detected by suffix rules alone.
 * Maps the inflected form (lowercase) → { base, suffix }.
 */
const IRREGULAR_FORMS: Readonly<Record<string, StemResult>> = {
  fought: { base: "fight", suffix: "" },
  brought: { base: "bring", suffix: "" },
  thought: { base: "think", suffix: "" },
  caught: { base: "catch", suffix: "" },
  taught: { base: "teach", suffix: "" },
  bought: { base: "buy", suffix: "" },
  sought: { base: "seek", suffix: "" },
  ran: { base: "run", suffix: "" },
  sang: { base: "sing", suffix: "" },
  rang: { base: "ring", suffix: "" },
  swam: { base: "swim", suffix: "" },
  spoke: { base: "speak", suffix: "" },
  broke: { base: "break", suffix: "" },
  rode: { base: "ride", suffix: "" },
  wrote: { base: "write", suffix: "" },
  went: { base: "go", suffix: "" },
  was: { base: "be", suffix: "" },
  were: { base: "be", suffix: "" },
  had: { base: "have", suffix: "" },
  did: { base: "do", suffix: "" },
  made: { base: "make", suffix: "" },
  said: { base: "say", suffix: "" },
  told: { base: "tell", suffix: "" },
  came: { base: "come", suffix: "" },
  took: { base: "take", suffix: "" },
  gave: { base: "give", suffix: "" },
  knew: { base: "know", suffix: "" },
  grew: { base: "grow", suffix: "" },
  flew: { base: "fly", suffix: "" },
  drew: { base: "draw", suffix: "" },
  threw: { base: "throw", suffix: "" },
  blew: { base: "blow", suffix: "" },
  children: { base: "child", suffix: "" },
  lives: { base: "life", suffix: "s" },
  wives: { base: "wife", suffix: "s" },
  knives: { base: "knife", suffix: "s" },
  leaves: { base: "leaf", suffix: "s" },
  wolves: { base: "wolf", suffix: "s" },
  feet: { base: "foot", suffix: "" },
  teeth: { base: "tooth", suffix: "" },
  geese: { base: "goose", suffix: "" },
  mice: { base: "mouse", suffix: "" },
  men: { base: "man", suffix: "" },
  women: { base: "woman", suffix: "" },
};

/**
 * Priority-ordered suffix detection rules.
 * Each rule: { suffix, minBase (minimum remaining chars), strip (chars to remove), restore (optional string to add back) }
 *
 * Handles consonant doubling (e.g. "running" → "run", "stopped" → "stop") by
 * checking if the base ends in a doubled consonant after stripping.
 */
interface SuffixRule {
  suffix: string;
  minBase: number;
  strip: number;
  restore?: string;
  label: string;
}

const SUFFIX_RULES: SuffixRule[] = [
  { suffix: "iest", minBase: 3, strip: 4, restore: "y", label: "est" },
  { suffix: "ied", minBase: 3, strip: 3, restore: "y", label: "ed" },
  { suffix: "ies", minBase: 3, strip: 3, restore: "y", label: "s" },
  { suffix: "ness", minBase: 4, strip: 4, restore: "", label: "ness" },
  { suffix: "ings", minBase: 4, strip: 4, restore: "", label: "ing" },
  { suffix: "ing", minBase: 3, strip: 3, restore: "", label: "ing" },
  { suffix: "ers", minBase: 4, strip: 3, restore: "", label: "er" },
  { suffix: "est", minBase: 4, strip: 3, restore: "", label: "est" },
  { suffix: "ed", minBase: 3, strip: 2, restore: "", label: "ed" },
  { suffix: "er", minBase: 3, strip: 2, restore: "", label: "er" },
  { suffix: "ly", minBase: 4, strip: 2, restore: "", label: "ly" },
  { suffix: "s", minBase: 3, strip: 1, restore: "", label: "s" },
];

const VOWELS = new Set(["a", "e", "i", "o", "u"]);
/** "y" counts as a vowel when checking whether a stripped base has any syllable. */
const HAS_VOWEL_RE = /[aeiouy]/;

function isConsonant(ch: string): boolean {
  return /[a-z]/.test(ch) && !VOWELS.has(ch);
}

/**
 * Consonants that are typically doubled in base-word spelling (call, pass, staff, buzz).
 * Inflection doubling (run→running, stop→stopped) occurs with b, d, g, m, n, p, r, t
 * but NOT with l, s, f, or z — so we never strip those.
 */
const NEVER_UNDOUBLE = new Set(["l", "s", "f", "z"]);

/**
 * After stripping a suffix, un-double a doubled consonant if the doubling
 * was inflection-induced (e.g. "runn" → "run", "stopp" → "stop").
 * Does NOT un-double naturally-doubled endings like "call" → keeps "call" not "cal",
 * or "pass" → keeps "pass" not "pas".
 */
function undoDoubling(stem: string): string {
  if (stem.length < 2) return stem;
  const last = stem[stem.length - 1]!;
  const prev = stem[stem.length - 2]!;
  if (last === prev && isConsonant(last) && !NEVER_UNDOUBLE.has(last)) {
    const withoutDouble = stem.slice(0, -1);
    // Only un-double if the remaining base contains at least one vowel
    if (HAS_VOWEL_RE.test(withoutDouble)) {
      return withoutDouble;
    }
  }
  return stem;
}

/**
 * Detects common English inflection suffixes and returns the base + suffix.
 * Returns `{ base: word, suffix: "" }` if no suffix is detected.
 *
 * Handles:
 *   -ing (running→run, fighting→fight)
 *   -ed  (walked→walk, stopped→stop, cried→cry)
 *   -s/-es/-ies (rivers→river, tries→try)
 *   -er/-est/-iest (brighter→bright, happiest→happy)
 *   -ly (quickly→quick)
 *   -ness (darkness→dark)
 *   Irregular forms via exception map (fought→fight, etc.)
 */
export function stemForRhyme(word: string): StemResult {
  const w = word.toLowerCase().replace(/[^a-z']/g, "");
  if (!w) return { base: w, suffix: "" };

  // Exception map first
  const irregular = IRREGULAR_FORMS[w];
  if (irregular) return irregular;

  for (const rule of SUFFIX_RULES) {
    if (!w.endsWith(rule.suffix)) continue;
    const stripped = w.slice(0, w.length - rule.strip) + (rule.restore ?? "");
    if (stripped.length < rule.minBase) continue;
    // Must have at least one vowel (including 'y') in the remaining base
    if (!HAS_VOWEL_RE.test(stripped)) continue;

    const base = undoDoubling(stripped);
    // Sanity: base must be at least 2 characters
    if (base.length < 2) continue;

    return { base, suffix: rule.label };
  }

  return { base: w, suffix: "" };
}
