#!/usr/bin/env tsx
/* eslint-disable no-console */
/**
 * generate-phoneme-data.ts
 *
 * Reads the full CMU Pronouncing Dictionary (cmudict 0.7a, ~133 000 entries)
 * and emits lib/rhyme-data/src/phoneme-data.ts containing a complete
 * PhonemeIndex — replacing the former hand-curated ~3 000-word subset.
 *
 * Compact format: only the `perfectMap` is stored.  The vowel key and
 * consonant key are fully derivable from the phoneme-tail key at runtime
 * (vowel = key.slice(0, 2), consonant = key.slice(2)) and are therefore
 * NOT stored, keeping the output ~45 % smaller than a naive three-map dump.
 *
 * Also emits PHONEME_HOMOPHONES: a map from each word to its homophone
 * siblings — distinct headwords that share the exact same full phoneme
 * sequence (e.g. "to", "too", "two" all → T UW).  Only primary-pronunciation
 * entries are compared; alternate-pronunciation (N) variants are excluded.
 *
 * Usage:
 *   pnpm --filter @workspace/rhyme-data run generate
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DICT_PATH = path.resolve(__dirname, "../node_modules/cmudict/lib/cmu/cmudict.0.7a");
const OUT_PATH = path.resolve(__dirname, "../src/phoneme-data.ts");
const ALT_PRIMARY_PATH = path.resolve(__dirname, "../src/phoneme-alt-primary.ts");
const HOMOPHONES_PATH = path.resolve(__dirname, "../src/phoneme-homophones.ts");

const VOWELS = new Set([
  "AA",
  "AE",
  "AH",
  "AO",
  "AW",
  "AY",
  "EH",
  "ER",
  "EY",
  "IH",
  "IY",
  "OW",
  "OY",
  "UH",
  "UW",
]);

function stripStress(phoneme: string): string {
  return phoneme.replace(/[012]$/, "");
}

function isVowel(phoneme: string): boolean {
  return VOWELS.has(stripStress(phoneme));
}

/**
 * Derive the rhyme-tail key from a phoneme sequence.
 * The tail starts at the last stressed vowel (stress 1 or 2).
 * Falls back to any vowel for unstressed mono-syllables.
 * Returns null only if no vowel is present at all.
 */
function getRhymeTail(phonemes: string[]): string | null {
  let lastStressedIdx = -1;
  for (let i = 0; i < phonemes.length; i++) {
    const p = phonemes[i];
    if (isVowel(p) && (p.endsWith("1") || p.endsWith("2"))) {
      lastStressedIdx = i;
    }
  }

  if (lastStressedIdx === -1) {
    for (let i = 0; i < phonemes.length; i++) {
      if (isVowel(phonemes[i])) {
        lastStressedIdx = i;
      }
    }
  }

  if (lastStressedIdx === -1) return null;

  return phonemes.slice(lastStressedIdx).map(stripStress).join("");
}

function main(): void {
  const raw = fs.readFileSync(DICT_PATH, "utf8");
  const lines = raw.split("\n");

  const perfectMap = new Map<string, Set<string>>();

  /**
   * Maps each word to its primary-pronunciation rhyme-tail key.
   * Set only for entries without the `(N)` alternate suffix.
   * Used to produce PHONEME_ALT_PRIMARY so callers can resolve
   * `getPhonemeKey(word)` to the primary key even when the word
   * appears in multiple buckets due to alternate pronunciations.
   */
  const primaryKeyForWord = new Map<string, string>();
  /**
   * Words whose entry has at least one `(N)` alternate in the dict.
   * A word is added here when any alternate entry for it is processed.
   */
  const wordsWithAlternates = new Set<string>();

  /**
   * Maps full phoneme sequence (all phonemes stripped of stress, joined) to
   * the set of primary-pronunciation headwords with that sequence.
   * Used to detect true homophone clusters (e.g. "to"/"too"/"two" → "TUW").
   */
  const fullSeqToWords = new Map<string, Set<string>>();

  let parsed = 0;
  let altParsed = 0;
  let skipped = 0;

  for (const line of lines) {
    if (line.startsWith(";")) continue;
    if (!line.trim()) continue;

    const sepIdx = line.indexOf("  ");
    if (sepIdx === -1) continue;

    const wordRaw = line.slice(0, sepIdx);
    const phonemeStr = line.slice(sepIdx + 2).trim();

    const isAlternate = /\(\d+\)$/.test(wordRaw);

    // Strip alternate suffix (e.g. "ROUTE(1)" → "ROUTE") then normalise
    const wordRawBase = isAlternate ? wordRaw.replace(/\(\d+\)$/, "") : wordRaw;
    const word = wordRawBase.toLowerCase().replace(/[^a-z']/g, "");
    if (!word) continue;

    const phonemes = phonemeStr.split(" ").filter(Boolean);
    const tail = getRhymeTail(phonemes);
    if (!tail) {
      skipped++;
      continue;
    }

    if (!perfectMap.has(tail)) perfectMap.set(tail, new Set());
    perfectMap.get(tail)!.add(word);

    if (!isAlternate) {
      primaryKeyForWord.set(word, tail);
      parsed++;

      // Track full phoneme sequence for homophone detection.
      // Only primary entries are considered so that alternate pronunciations
      // of the SAME word (e.g. "either" having two pronunciations) don't
      // create a spurious self-homophone entry.
      const fullSeq = phonemes.map(stripStress).join("");
      if (!fullSeqToWords.has(fullSeq)) fullSeqToWords.set(fullSeq, new Set());
      fullSeqToWords.get(fullSeq)!.add(word);
    } else {
      wordsWithAlternates.add(word);
      altParsed++;
    }
  }

  console.log(`Parsed:             ${parsed.toLocaleString()} primary entries`);
  console.log(`Parsed:             ${altParsed.toLocaleString()} alternate entries`);
  console.log(`Skipped (no vowel): ${skipped}`);
  console.log(`Words with alternates: ${wordsWithAlternates.size.toLocaleString()}`);
  console.log(`Unique rhyme groups: ${perfectMap.size.toLocaleString()}`);

  // ── Build PHONEME_HOMOPHONES ────────────────────────────────────────────
  // Homophone cluster = 2+ distinct headwords sharing the exact same full
  // phoneme sequence.  Emit every member mapped to its sorted sibling list.
  const homophoneMap = new Map<string, string[]>();
  let homophoneClusters = 0;
  let homophoneWords = 0;
  for (const words of fullSeqToWords.values()) {
    if (words.size < 2) continue;
    homophoneClusters++;
    const sorted = [...words].sort();
    homophoneWords += sorted.length;
    for (const w of sorted) {
      homophoneMap.set(
        w,
        sorted.filter((s) => s !== w),
      );
    }
  }
  console.log(`Homophone clusters: ${homophoneClusters.toLocaleString()}`);
  console.log(`Words in clusters:  ${homophoneWords.toLocaleString()}`);

  // Sort keys; sort word lists alphabetically
  const sortedEntries = [...perfectMap.entries()].sort(([a], [b]) => a.localeCompare(b));

  // Emit only perfectMap — keyVowel and keyConsonant are derived at runtime
  // from the key name (vowel = key.slice(0,2), consonant = key.slice(2)).
  const perfectLines = sortedEntries.map(([key, words]) => {
    const sortedWords = [...words].sort();
    const wordList = sortedWords.map((w) => JSON.stringify(w)).join(", ");
    return `    ${key}: [${wordList}]`;
  });

  const stats_before = { perfectMapGroups: perfectMap.size, entries: parsed + altParsed };

  // Build PHONEME_ALT_PRIMARY: for each word that has at least one alternate
  // pronunciation, record its primary bucket key so index.ts can restore the
  // primary mapping after PHONEME_DATA iteration (which visits keys in
  // alphabetical order and therefore does not guarantee primary-first order).
  const altPrimaryLines = [...wordsWithAlternates]
    .sort()
    .filter((w) => primaryKeyForWord.has(w))
    .map((w) => `  ${JSON.stringify(w)}: ${JSON.stringify(primaryKeyForWord.get(w)!)}`);

  // Build PHONEME_HOMOPHONES lines
  const homophoneLines = [...homophoneMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([word, siblings]) => {
      const sibList = siblings.map((s) => JSON.stringify(s)).join(", ");
      return `  ${JSON.stringify(word)}: [${sibList}]`;
    });

  // ── phoneme-data.ts: PHONEME_DATA only ────────────────────────────────
  const dataOutput = [
    `/**`,
    ` * AUTO-GENERATED by scripts/generate-phoneme-data.ts`,
    ` * Source: CMU Pronouncing Dictionary 0.7a (~133 000 entries)`,
    ` *`,
    ` * DO NOT EDIT by hand — re-run the generator script instead:`,
    ` *   pnpm --filter @workspace/rhyme-data run generate`,
    ` *`,
    ` * Keys use simplified ARPAbet notation:`,
    ` *   vowel-phoneme (2 chars) + final consonant cluster`,
    ` * Vowels: AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW`,
    ` *`,
    ` * The vowel key and consonant key are NOT stored here — they are derived`,
    ` * directly from the perfectMap key at runtime:`,
    ` *   vowelKey     = key.slice(0, 2)`,
    ` *   consonantKey = key.slice(2)`,
    ` *`,
    ` * Compact format: only the perfectMap is stored here.`,
    ` * keyVowel and keyConsonant were removed (~45% smaller than naive 3-map dump).`,
    ` *`,
    ` * Alternate pronunciations (PHONEME_ALT_PRIMARY) and homophones`,
    ` * (PHONEME_HOMOPHONES) are written to their own separate files so they`,
    ` * can be lazy-loaded after the primary phoneme index is in place.`,
    ` *`,
    ` * Measured bundle impact (artifacts/lyric-assistant Vite build):`,
    ` *   phoneme-data chunk: ~1 649 kB minified / ~522 kB gzip`,
    ` *   vs. former 3 000-word hand-curated file: ~60 kB / ~18 kB gzip`,
    ` *   delta: +1 589 kB unminified  /  +504 kB gzip`,
    ` *`,
    ` * Note: the minimum raw storage for ${stats_before.entries.toLocaleString()} word-key pairs is ~1.6 MB`,
    ` * (123 k × avg 13 bytes), so further reduction requires either server-side`,
    ` * loading (see follow-up task #922) or lossy filtering.`,
    ` *`,
    ` * Example: "fight" and "night" → AYT  (AY vowel + T consonant)`,
    ` *          "break" and "steak" → EYK  (EY vowel + K consonant)`,
    ` *          "blue"  and "shoe"  → UW   (UW vowel, no consonant)`,
    ` */`,
    ``,
    `/** perfect rhyme key → alphabetically ordered word list */`,
    `export type PerfectMap = Record<string, string[]>;`,
    ``,
    `export const PHONEME_DATA: PerfectMap = {`,
    perfectLines.join(",\n"),
    `};`,
    ``,
  ].join("\n");

  // ── phoneme-alt-primary.ts: PHONEME_ALT_PRIMARY only ──────────────────
  const altPrimaryOutput = [
    `/**`,
    ` * AUTO-GENERATED by scripts/generate-phoneme-data.ts`,
    ` * DO NOT EDIT by hand — re-run the generator script instead:`,
    ` *   pnpm --filter @workspace/rhyme-data run generate`,
    ` *`,
    ` * Primary phoneme-tail key for every word that has one or more alternate`,
    ` * pronunciations in the CMU dict.  A word can appear in multiple buckets of`,
    ` * PHONEME_DATA (one per pronunciation), but getPhonemeKey() must always`,
    ` * return the primary key — the one derived from the un-suffixed dict entry.`,
    ` *`,
    ` * Only words with at least one WORD(N) entry are listed here; words with a`,
    ` * single pronunciation are absent and can be looked up directly in PHONEME_DATA.`,
    ` */`,
    `export const PHONEME_ALT_PRIMARY: Record<string, string> = {`,
    altPrimaryLines.join(",\n"),
    `};`,
    ``,
  ].join("\n");

  // ── phoneme-homophones.ts: PHONEME_HOMOPHONES only ────────────────────
  const homophonesOutput = [
    `/**`,
    ` * AUTO-GENERATED by scripts/generate-phoneme-data.ts`,
    ` * DO NOT EDIT by hand — re-run the generator script instead:`,
    ` *   pnpm --filter @workspace/rhyme-data run generate`,
    ` *`,
    ` * Homophone siblings for each word that shares its exact full phoneme sequence`,
    ` * (all phonemes stripped of stress markers) with at least one other headword.`,
    ` *`,
    ` * Only primary-pronunciation headwords are compared, so alternate WORD(N)`,
    ` * entries for the same headword are excluded (avoiding self-homophone entries).`,
    ` *`,
    ` * Example: "to", "too", "two" all have phoneme sequence T UW`,
    ` *   PHONEME_HOMOPHONES["to"]  → ["too", "two"]`,
    ` *   PHONEME_HOMOPHONES["too"] → ["to",  "two"]`,
    ` *   PHONEME_HOMOPHONES["two"] → ["to",  "too"]`,
    ` */`,
    `export const PHONEME_HOMOPHONES: Record<string, string[]> = {`,
    homophoneLines.join(",\n"),
    `};`,
    ``,
  ].join("\n");

  fs.writeFileSync(OUT_PATH, dataOutput, "utf8");
  fs.writeFileSync(ALT_PRIMARY_PATH, altPrimaryOutput, "utf8");
  fs.writeFileSync(HOMOPHONES_PATH, homophonesOutput, "utf8");

  const dataStats = fs.statSync(OUT_PATH);
  const altStats = fs.statSync(ALT_PRIMARY_PATH);
  const homStats = fs.statSync(HOMOPHONES_PATH);
  console.log(`Written: ${OUT_PATH} (${(dataStats.size / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`Written: ${ALT_PRIMARY_PATH} (${(altStats.size / 1024).toFixed(0)} kB)`);
  console.log(`Written: ${HOMOPHONES_PATH} (${(homStats.size / 1024 / 1024).toFixed(2)} MB)`);
  console.log(
    `Groups: ${stats_before.perfectMapGroups.toLocaleString()}, entries: ${stats_before.entries.toLocaleString()}`,
  );
}

main();
