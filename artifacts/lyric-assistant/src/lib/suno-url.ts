/**
 * Extracts a human-readable label from a Suno URL.
 *
 * Suno URL patterns handled:
 *   https://suno.com/song/my-cool-song-slug
 *   https://app.suno.ai/song/abc1234
 *   https://suno.com/s/shortid
 *
 * The last non-empty path segment is used as the slug. Hyphens are replaced
 * with spaces and the first character is uppercased. If the URL cannot be
 * parsed or yields no usable segment the `fallback` value is returned.
 */
export function parseSunoLabel(url: string, fallback: string): string {
  try {
    const { pathname } = new URL(url);
    const segments = pathname.split("/").filter(Boolean);
    const slug = segments[segments.length - 1];
    if (!slug) return fallback;
    const label = slug.replace(/-/g, " ").trim();
    if (!label) return fallback;
    const titled = label.charAt(0).toUpperCase() + label.slice(1);
    return titled.length > 32 ? titled.slice(0, 31) + "…" : titled;
  } catch {
    return fallback;
  }
}
