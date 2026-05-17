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
 * Usage:
 *   pnpm --filter @workspace/rhyme-data run generate
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DICT_PATH = path.resolve(__dirname, "../node_modules/cmudict/lib/cmu/cmudict.0.7a");
const OUT_PATH = path.resolve(__dirname, "../src/phoneme-data.ts");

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

  const output = [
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
    ` * Compact format: only perfectMap + altPrimary are persisted.`,
    ` * keyVowel and keyConsonant were removed (~45% smaller than naive 3-map dump).`,
    ` *`,
    ` * Alternate pronunciations: words with WORD(N) entries in CMU dict appear in`,
    ` * multiple perfectMap buckets so they surface as rhymes for both pronunciations.`,
    ` * PHONEME_ALT_PRIMARY records each such word's primary bucket key so`,
    ` * getPhonemeKey() always returns the primary pronunciation key.`,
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
    `/**`,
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

  fs.writeFileSync(OUT_PATH, output, "utf8");

  const stats = fs.statSync(OUT_PATH);
  const sizeMB = (stats.size / 1024 / 1024).toFixed(2);
  const sizeKB = (stats.size / 1024).toFixed(0);
  console.log(`Written: ${OUT_PATH}`);
  console.log(`File size: ${sizeMB} MB (${sizeKB} kB uncompressed)`);
  console.log(
    `Groups: ${stats_before.perfectMapGroups.toLocaleString()}, entries: ${stats_before.entries.toLocaleString()}`,
  );
}

main();
