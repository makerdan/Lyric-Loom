function countSyllables(word: string): number {
  word = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!word) return 0;
  if (word.length <= 2) return 1;
  const cleaned = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "");
  const matches = cleaned.match(/[aeiouy]{1,2}/g);
  return matches ? Math.max(1, matches.length) : 1;
}

export function lineSyllables(line: string): number {
  return line
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .reduce((sum, w) => sum + countSyllables(w), 0);
}

function endWord(line: string): string {
  const words = line
    .trim()
    .replace(/[^a-zA-Z\s]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  return words[words.length - 1]?.toLowerCase() ?? "";
}

function lastTwoPhonemes(word: string): string {
  const vowels = "aeiouy";
  let lastVowelIdx = -1;
  for (let i = word.length - 1; i >= 0; i--) {
    if (vowels.includes(word[i]!)) {
      lastVowelIdx = i;
      break;
    }
  }
  return lastVowelIdx >= 0 ? word.slice(lastVowelIdx) : word.slice(-2);
}

export function computeSyllableConsistency(origLines: string[], variantLines: string[]): number {
  if (origLines.length === 0) return 100;
  const len = Math.min(origLines.length, variantLines.length);
  let totalDiff = 0;
  for (let i = 0; i < len; i++) {
    const origSyl = lineSyllables(origLines[i]!);
    const varSyl = lineSyllables(variantLines[i]!);
    if (origSyl === 0) continue;
    const diff = Math.abs(origSyl - varSyl) / origSyl;
    totalDiff += diff;
  }
  const avgDiff = totalDiff / len;
  return Math.round(Math.max(0, Math.min(100, (1 - avgDiff) * 100)));
}

export function computeRhymeStrength(lines: string[]): number {
  if (lines.length < 2) return 50;
  let rhymeCount = 0;
  let pairs = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    const a = endWord(lines[i]!);
    const b = endWord(lines[i + 1]!);
    if (!a || !b || a === b) continue;
    pairs++;
    const phonA = lastTwoPhonemes(a);
    const phonB = lastTwoPhonemes(b);
    if (phonA === phonB) {
      rhymeCount++;
    } else if (phonA.slice(-1) === phonB.slice(-1)) {
      rhymeCount += 0.5;
    }
  }
  if (pairs === 0) return 50;
  return Math.round(Math.min(100, (rhymeCount / pairs) * 100));
}
