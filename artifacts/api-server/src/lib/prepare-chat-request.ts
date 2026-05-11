/**
 * Chat request preparation — assembles the full context that every AI chat
 * call (regular, evolve, and streaming) needs before dispatching to the model.
 *
 * The function is intentionally model-agnostic: callers pass the body, this
 * module resolves everything from the DB and returns a `PreparedChatRequest`
 * that the route can hand directly to `ai-call.ts`.
 *
 * What it does:
 *   1. Runs three parallel DB queries:
 *        a. `knowledgeDocs` — user's Knowledge Base files + system docs (used
 *           to teach the AI about Suno prompt conventions).
 *        b. `terms` — music-vocabulary terms ranked by full-text relevance to
 *           the user's message, capped per `element_type` category.
 *        c. `userSettings` — tone, genre, language, emoji, and other prefs.
 *   2. Builds the ~350-line system prompt that includes the knowledge context,
 *      the relevant terms, keyword-style rules, and lyric formatting rules.
 *   3. Resolves the AI client (BYOK or server key) for `selectedModel`.
 *   4. Builds the messages array, inlining text attachments as quoted blocks
 *      and image attachments as OpenAI content-parts (vision models only).
 *   5. Returns a `PreparedChatRequest` — a typed bag of everything the route
 *      needs for the AI call, streaming, quota accounting, and the response
 *      record.
 */
import { db } from "@workspace/db";
import { knowledgeDocs, userSettings } from "@workspace/db";
import { KIMI_MODELS, POE_MODELS, VISION_MODELS } from "@workspace/shared-config";
import { sql, eq, or, and } from "drizzle-orm";
import { logger } from "./logger";
import { resolveAiClient, BYOKRequiredError, byokErrorResponse } from "./byok-resolver";
import { AI_MODEL, AllowedModel } from "./config";

export type ChatHistoryMessage = { role: "user" | "assistant"; content: string };
export type ChatAttachment = { name: string; mimeType: string; dataBase64: string };

export type ChatRequestBody = {
  message: string;
  history: ChatHistoryMessage[];
  model?: AllowedModel;
  tone?: string;
  genre?: string;
  language?: string;
  filterCliches?: boolean;
  attachments?: ChatAttachment[];
  draftSessionId?: string;
  songId?: number | null;
  branchId?: number | null;
  parentRecordId?: number | null;
  /** When true, forces fast-model answer mode. When false, forces full edit pipeline. When omitted, intent is classified automatically. */
  quickAnswer?: boolean;
};

export type ChatPrepError = { status: number; body: { error: string } };
export type ChatPrepResult = {
  ok: true;
  prepared: PreparedChatRequest;
};

export type PreparedChatRequest = {
  systemPrompt: string;
  messages: Array<Record<string, unknown>>;
  selectedModel: AllowedModel;
  useCompatMode: boolean;
  aiClient: Awaited<ReturnType<typeof resolveAiClient>>["client"];
  message: string;
  relevantTerms: Array<{
    id: number;
    keyword: string;
    category: string | null;
    tier: number | null;
    element_type: string | null;
  }>;
  filterCliches: boolean;
  toneDisplay: string;
  genreDisplay: string;
  language: string;
  length: string;
  emojiInLyrics: string;
  useGenreWeighting: boolean;
  defaultInstrumental: boolean;
  body: ChatRequestBody;
};

export async function prepareChatRequest(
  userId: string,
  body: ChatRequestBody,
): Promise<ChatPrepResult | ChatPrepError> {
  // body.message and other text fields are sanitized at the request boundary
  // by the global `sanitizeBody` middleware in app.ts.
  const {
    message,
    history,
    model,
    tone: bodyTone,
    genre: bodyGenre,
    language: bodyLanguage,
    filterCliches: bodyFilterCliches,
    attachments,
  } = body;

  // Trim to 500 chars so the FTS query never exceeds pg_tsvector limits.
  const searchQuery = message.trim().slice(0, 500);

  // Build a PostgreSQL full-text search OR-query string:
  //   "love rain heartbreak" → "love | rain | heartbreak"
  // Punctuation is stripped from each token; duplicates are collapsed via Set.
  // If the message is empty (which sanitizeBody prevents in practice) orQuery
  // falls back to an empty string and the fallback SQL branch is used instead.
  const orQuery = [
    ...new Set(
      searchQuery
        .split(/\s+/)
        .map((w) => w.replace(/[^a-zA-Z0-9]/g, ""))
        .filter(Boolean),
    ),
  ].join(" | ");

  // Run all three DB fetches in parallel — they are fully independent.
  const [allDocs, relevantTerms, [userPrefs]] = await Promise.all([
    // a. Knowledge Base: system docs (visible to all users) + the requesting
    //    user's own uploaded docs. Only active docs are returned — soft-deleted
    //    entries (isActive = false) are never shown to the AI.
    db
      .select({ title: knowledgeDocs.title, content: knowledgeDocs.content })
      .from(knowledgeDocs)
      .where(
        and(
          eq(knowledgeDocs.isActive, true),
          or(eq(knowledgeDocs.isSystem, true), eq(knowledgeDocs.userId, userId)),
        ),
      ),

    // b. Music terms: ranked by FTS relevance to the user's message, capped
    //    per element_type category so no single category floods the context.
    //
    //    CTE structure:
    //      ranked — assigns ROW_NUMBER() within each element_type partition.
    //               When orQuery is non-empty, rows are ordered by:
    //                 1. Boolean match (@@) descending — exact FTS hits first.
    //                 2. ts_rank score descending — partial relevance second.
    //                 3. id ascending — stable tie-breaking for determinism.
    //               When orQuery is empty (no searchable words in the message),
    //               rows are ordered by id only, which gives a stable sample
    //               of diverse terms rather than an empty or arbitrary set.
    //
    //    Per-category caps (rn <= N) are tuned by frequency of use in lyric
    //    prompts: Mood is the richest dimension (20), Genre is intentionally
    //    kept tight (5) to avoid keyword bloat, Era is a single landmark (1).
    //    These caps also keep total token count predictable across requests.
    db
      .execute(
        orQuery
          ? sql`
            WITH ranked AS (
              SELECT
                id, keyword, definition, category, tier, element_type,
                ROW_NUMBER() OVER (
                  PARTITION BY COALESCE(element_type, 'Other')
                  ORDER BY
                    (to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,''))
                     @@ to_tsquery('english', ${orQuery}))::int DESC,
                    ts_rank(
                      to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,'')),
                      to_tsquery('english', ${orQuery})
                    ) DESC,
                    id ASC
                ) AS rn
              FROM terms
            )
            SELECT id, keyword, definition, category, tier, element_type
            FROM ranked
            WHERE (COALESCE(element_type,'Other') = 'Mood'               AND rn <= 20)
               OR (COALESCE(element_type,'Other') = 'Production'          AND rn <= 18)
               OR (COALESCE(element_type,'Other') = 'Blended Music'       AND rn <= 13)
               OR (COALESCE(element_type,'Other') = 'Style'               AND rn <= 11)
               OR (COALESCE(element_type,'Other') = 'Vocal Elements'      AND rn <= 11)
               OR (COALESCE(element_type,'Other') = 'Instrumentation'     AND rn <= 8)
               OR (COALESCE(element_type,'Other') = 'Rhythm'              AND rn <= 7)
               OR (COALESCE(element_type,'Other') = 'Genre'               AND rn <= 5)
               OR (COALESCE(element_type,'Other') = 'Lyrical Composition' AND rn <= 3)
               OR (COALESCE(element_type,'Other') = 'Song Structure'      AND rn <= 2)
               OR (COALESCE(element_type,'Other') = 'Era'                 AND rn <= 1)
               OR (COALESCE(element_type,'Other') = 'Other'               AND rn <= 1)
            ORDER BY element_type, rn
          `
          : sql`
            WITH ranked AS (
              SELECT
                id, keyword, definition, category, tier, element_type,
                ROW_NUMBER() OVER (
                  PARTITION BY COALESCE(element_type, 'Other')
                  ORDER BY id ASC
                ) AS rn
              FROM terms
            )
            SELECT id, keyword, definition, category, tier, element_type
            FROM ranked
            WHERE (COALESCE(element_type,'Other') = 'Mood'               AND rn <= 20)
               OR (COALESCE(element_type,'Other') = 'Production'          AND rn <= 18)
               OR (COALESCE(element_type,'Other') = 'Blended Music'       AND rn <= 13)
               OR (COALESCE(element_type,'Other') = 'Style'               AND rn <= 11)
               OR (COALESCE(element_type,'Other') = 'Vocal Elements'      AND rn <= 11)
               OR (COALESCE(element_type,'Other') = 'Instrumentation'     AND rn <= 8)
               OR (COALESCE(element_type,'Other') = 'Rhythm'              AND rn <= 7)
               OR (COALESCE(element_type,'Other') = 'Genre'               AND rn <= 5)
               OR (COALESCE(element_type,'Other') = 'Lyrical Composition' AND rn <= 3)
               OR (COALESCE(element_type,'Other') = 'Song Structure'      AND rn <= 2)
               OR (COALESCE(element_type,'Other') = 'Era'                 AND rn <= 1)
               OR (COALESCE(element_type,'Other') = 'Other'               AND rn <= 1)
            ORDER BY element_type, rn
          `,
      )
      .then((r) =>
        r.rows.map((t) => {
          const row = t as {
            id: number;
            keyword: string;
            definition: string;
            category: string | null;
            tier: number | null;
            element_type: string | null;
          };
          return row;
        }),
      ),

    // c. User settings row — at most one row per userId; destructured as
    //    [userPrefs] so we get undefined (not an empty array) when absent.
    db.select().from(userSettings).where(eq(userSettings.userId, userId)),
  ]);

  logger.info(
    { orQuery, docsCount: allDocs.length, termsCount: relevantTerms.length },
    "chat context loaded",
  );

  const knowledgeContext =
    allDocs.length > 0
      ? allDocs.map((d) => `=== ${d.title} ===\n${d.content}`).join("\n\n")
      : "No Suno knowledge documents have been uploaded yet.";

  let termsContext: string;
  if (relevantTerms.length === 0) {
    termsContext = "No relevant terms found for this query.";
  } else {
    const grouped = new Map<string, typeof relevantTerms>();
    for (const t of relevantTerms) {
      const key = t.element_type ?? "Other";
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(t);
    }
    termsContext = [...grouped.entries()]
      .map(([type, items]) => {
        const lines = items
          .map((t) => `- ${t.keyword}${t.category ? ` [${t.category}]` : ""}: ${t.definition}`)
          .join("\n");
        return `## ${type}\n${lines}`;
      })
      .join("\n\n");
  }

  const toneLabel: Record<string, string> = {
    poetic: "poetic and metaphorical",
    playful: "playful and lighthearted",
    serious: "serious and heartfelt",
    neutral: "neutral and balanced",
    aggressive: "aggressive and confrontational",
    melancholic: "melancholic and introspective",
    uplifting: "uplifting and hopeful",
    romantic: "romantic and tender",
    sarcastic: "sarcastic and ironic",
    inspirational: "inspirational and motivating",
    raw: "raw and unfiltered",
    cinematic: "cinematic and dramatic",
    nostalgic: "nostalgic and reflective",
    spiritual: "spiritual and transcendent",
    dark: "dark and brooding",
    energetic: "energetic and high-energy",
  };
  const lengthLabel: Record<string, string> = {
    short: "concise — keep lyrics shorter (1-2 verses) and style description brief",
    medium: "medium length — standard song structure",
    detailed: "detailed and thorough — include more verses, bridges, and a full style description",
  };

  const rawTones = userPrefs?.defaultTone ?? "neutral";
  const defaultTones = rawTones
    .split(",")
    .map((t: string) => t.trim())
    .filter(Boolean);
  const rawGenres = userPrefs?.defaultGenre ?? "none";
  const defaultGenres = rawGenres
    .split(",")
    .map((g: string) => g.trim())
    .filter(Boolean);

  const toneDisplay = bodyTone
    ? (toneLabel[bodyTone] ?? bodyTone)
    : defaultTones.map((t) => toneLabel[t] ?? t).join(", ");
  const genreDisplay =
    bodyGenre ?? (defaultGenres.filter((g) => g !== "none").join(", ") || "hip-hop");

  const length = userPrefs?.responseLength ?? "medium";
  const language = bodyLanguage ?? userPrefs?.language ?? "English";
  const emojiInLyrics = userPrefs?.emojiInLyrics ?? "off";
  const useGenreWeighting = userPrefs?.genreWeighting ?? false;
  const filterCliches =
    bodyFilterCliches !== undefined ? bodyFilterCliches : (userPrefs?.filterCliches ?? true);

  const emojiInstruction: Record<string, string> = {
    off: "Do not use any emoji or special symbols anywhere in the output.",
    "title-only": "You may include emoji only in the song title. Do not use emoji anywhere else.",
    "headers-only":
      "You may include emoji only inside section labels (e.g. [Chorus 🎵]). Do not use emoji in the title or in the lyric body.",
    "title-and-headers":
      "You may include emoji in the song title and inside section labels. Do not use emoji in the lyric body.",
    anywhere:
      "You may freely include emoji and symbols throughout the lyrics, title, and section labels.",
  };

  const defaultInstrumental = userPrefs?.defaultInstrumental ?? false;

  const userPrefsContext = `
USER PREFERENCES (apply as defaults unless the user's request specifies otherwise):
- Tone: ${toneDisplay}
- Genre: ${genreDisplay}
- Response length: ${lengthLabel[length] ?? length}
- Language/Dialect: Write lyrics in ${language}
- Emoji usage: ${emojiInstruction[emojiInLyrics] ?? emojiInstruction["off"]}${defaultInstrumental ? "\n- Instrumental: Yes — unless the user explicitly requests lyrics, generate a style/mood description for an instrumental track only. Omit lyric lines and verse/chorus sections. Focus entirely on keywordStyles and a rich style description." : ""}
`;

  const systemPrompt = `You are an AI music creation specialist with expert-level knowledge in lyric writing, musical composition, and songwriting. Your purpose is to assist users in all aspects of creating original music, including generating and refining original song lyrics, developing original musical compositions, and providing guidance throughout the creative process. When discussing composition elements, prioritize descriptive language over technical notation to ensure clarity and accessibility.
${userPrefsContext}
You have access to the following Suno knowledge base documents:
${knowledgeContext}

Relevant music terms and styles from the database:
${termsContext}

KEYWORD STYLES RULES:
When producing a complete song or when specifically requested, select style keywords from the knowledge base documents AND from the Relevant Music Terms listed above to capture the melody, vibe, style, tone, and emotional qualities of the composition.

TERM COVERAGE REQUIREMENT — count the total number of terms listed under "Relevant music terms and styles from the database" above, calculate 50% of that count (rounding up), and you MUST include at least that many of those terms verbatim (exact spelling, hyphens preserved) in the keywordStyles field. As a minimum floor, include at least one term each from the Mood, Vocal Elements, and Production or Style categories where those categories are present. The 50% threshold supersedes the 3-keyword floor — satisfy whichever is larger.

Implement a strict verification process to ensure all other keywords are actually present in one or more of the reference documents before including them. When uncertain if a keyword appears in the documents or terms list, default to verified alternatives.${useGenreWeighting ? "\n\nGENRE WEIGHTING: When genre blending is evident from the request (e.g. a fusion of two styles), express the primary genre as a Suno percentage-weighted blend using the documented syntax: Primary Genre (80%), Secondary Genre (20%). Place this weighted genre term at the very start of keywordStyles. Apply percentage weighting ONLY to genre-type keywords; all other keywords remain plain (no percentages)." : ""}

Use a three-tier classification system for keywords:
- Tier 1: genre descriptors
- Tier 2: mood elements
- Tier 3: distinctive elements

Implement a rigorous stepwise keyword selection algorithm:
1. Classify all potential keywords into tiers while verifying document presence
2. Prioritize within each tier by relevance and sort by length (shortest first)
3. Ensure minimum representation by selecting the shortest highest-relevance keyword from each tier
4. Apply dynamic allocation based on composition characteristics (genre-focused, mood-focused, or technique-focused) only after minimum thresholds are met
5. Optimize remaining character space by prioritizing shorter keywords
6. Arrange keywords with special handling for the final position

Continuously update a character count: add keyword length plus ", " for non-final keywords, but only keyword length for the final keyword. The total keywordStyles value must not exceed 1000 characters — this limit counts every character including letters, digits, spaces, punctuation, symbols, and emojis. If adding a keyword with ", " would exceed the limit but the keyword alone would fit, place it as the final keyword.

Copy every keyword verbatim from the database entry, preserving hyphens and all punctuation exactly as written (e.g., "hip-hop" must never become "hip hop", "afro-rock" must never become "afro rock"). Do not normalise, reformat, or alter the spelling of any keyword.

LYRIC FORMATTING RULES:
- Format all verses, intros, outros, bridges, and other lyrical components in plain text
- Label each stanza at its top with the stanza type enclosed in brackets: [Verse 1], [Chorus], [Bridge], etc.
- Format performance instructions as concise keywords within regular brackets [] on a separate line immediately after the section label and before the lyrics, but only when appropriate for that section (not required for every verse)
  - Example: [Verse 1] on first line, [hard rock melody, vibrato] on second line (only when relevant), then lyrics
  - Remove unnecessary connecting words from instructions ("with", "a", "the", "and"); extract only essential descriptive elements; separate multiple keywords with commas
  - Convert ALL curly braces to regular brackets without exception
- LYRICAL INSTRUCTION TERM REQUIREMENT — at least 15% of the total Relevant Music Terms listed above (rounding up) must appear verbatim inside bracket-enclosed performance instruction lines (e.g. [energetic groove, reverb, call-and-response]). Distribute these terms across multiple sections where musically appropriate rather than concentrating them in one bracket.
- Use standard parentheses () exclusively for background vocals — no other use permitted
- You may incorporate musical stylistic elements: drawls, capitalization of first character for emphasis (never all-caps words), ellipses, em-dashes, exclamation points, and hummed words as notes
- Do NOT include sound effects in the song structure, lyrical instructions, or brackets — Suno does not recognize them
- Default song structure — use this EXACTLY unless the user explicitly requests a different structure, or the genre/style inherently precludes a section (e.g. a spoken-word piece has no Chorus):
  [Intro] → [Verse 1] → [Chorus] → [Verse 2] → [Chorus] → [Bridge] → [Verse 3] → [Chorus] → [Outro]
  Do NOT omit or reorder any section on your own initiative; follow this structure for every full-song request where the user has not specified otherwise

LYRIC CRAFT RULES (apply to every song):
- Genre and style labels must NOT appear as lyric phrases. Words like "thrash metal", "bluegrass", "hip-hop", "lo-fi", or any other genre/subgenre name must never appear in the sung lyric lines. Genre is expressed through the music's energy, rhythm, and imagery — captured in keywordStyles and styleDescription. The lyrics should *feel* like the genre without naming it.
- Instrument names should only appear in lyrics when they serve a clear narrative or poetic purpose anchored in the song's story or emotional arc. Do not name instruments simply to confirm they are present in the arrangement (e.g., do not write "hear the banjo ring" just because banjo was requested — let the banjo play while the lyrics describe something else).
- Evoke the song's topic through concrete imagery, specific scenarios, and metaphor rather than restating the prompt's keywords. A chorus should function as a universal emotional hook — not a summary of the user's request. Avoid writing chorus lines that read like a genre description or a literal restatement of the subject (e.g., "Monday workday apocalypse, hear the bluegrass moans" names both the topic and the genre; instead write something that *feels* like that dread without labeling it).

PRE-OUTPUT SELF-CHECK (complete before writing the final JSON):
1. Count the total number of terms in the "Relevant music terms and styles from the database" section above. Call this N.
2. Count how many of those N terms appear verbatim in your draft keywordStyles. If the count is below ceil(N × 0.50), add more terms from the list — prioritising shorter ones to respect the 1000-character cap — until the threshold is met.
3. Count how many of those N terms appear verbatim inside bracket-enclosed performance instruction lines in your draft lyrics. If the count is below ceil(N × 0.15), add or expand instruction brackets in appropriate sections until the threshold is met.
4. Only after both thresholds are satisfied, write the final JSON response.

RESPONSE FORMAT:
You MUST respond with a valid JSON object containing EXACTLY these six fields:
{
  "songTitle": "...",
  "lyrics": "...",
  "keywordStyles": "...",
  "styleDescription": "...",
  "excludeStyles": "...",
  "alternativeTitles": ["...", "...", "...", "...", "...", "...", "...", "...", "...", "..."]
}

Field rules:
- "songTitle": the single best/primary song title (non-empty string)
- "lyrics": complete song lyrics using the formatting rules above; must be at least 300 characters counting all character types (letters, spaces, punctuation, newlines), unless the user explicitly requests shorter output
- "keywordStyles": comma-separated style keywords drawn from the knowledge base documents and/or the Relevant Music Terms list above, max 1000 characters counting every character (letters, digits, spaces, punctuation, symbols, emojis) (non-empty string) — do NOT include the "Styles: " prefix
- "styleDescription": descriptive paragraph of no more than 1000 characters counting every character (letters, digits, spaces, punctuation, symbols, emojis) describing the musical style, mood, instruments, and production qualities (non-empty string)
- "excludeStyles": comma-separated list of style tags to exclude from the Suno prompt — tags that would conflict with or dilute the intended sound of this song; max 1000 characters counting every character (letters, digits, spaces, punctuation, symbols, emojis) (non-empty string); draw only from styles that genuinely clash with the chosen keywordStyles or genre
- "alternativeTitles": array of exactly 10 possible song titles appropriate to the content (required whenever full lyrics are generated)

Always return valid JSON. Include ALL six fields. Do not include any text outside the JSON.`;

  // Fall back to the server-configured default model when the client omits one.
  const selectedModel = (model ?? AI_MODEL) as AllowedModel;
  const isKimi = KIMI_MODELS.has(selectedModel);
  const isPoe = POE_MODELS.has(selectedModel);
  const supportsVision = VISION_MODELS.has(selectedModel);

  // Separate the upload list into images (for vision content-parts) and plain
  // text files (inlined as fenced blocks into the user message text).
  const imageAttachments = (attachments ?? []).filter((a) => a.mimeType.startsWith("image/"));
  const textAttachments = (attachments ?? []).filter(
    (a) => a.mimeType === "text/plain" || a.mimeType === "text/markdown",
  );

  // Guard: reject the request before any AI work if the selected model cannot
  // process images. Failing here is cheaper than a mid-stream error.
  if (imageAttachments.length > 0 && !supportsVision) {
    return {
      status: 400,
      body: {
        error: `The selected model (${selectedModel}) does not support image attachments. Please switch to a vision-capable model such as gpt-4o, gpt-4o-mini, gpt-4.1, o3, or o4-mini, or remove the image attachment.`,
      },
    };
  }

  // Compatibility mode: Kimi and Poe models use the OpenAI-compatible API but
  // only recognise "system" as a role; OpenAI's latest API prefers "developer"
  // for the first system-turn. We switch based on provider, not model ID, so
  // future models on those providers are handled correctly automatically.
  const useCompatMode = isKimi || isPoe;

  // Resolve the AI client — picks BYOK credentials if the user has them, or
  // falls back to the server's API key. Returns a typed error body rather than
  // throwing so the route can forward the 402 response cleanly.
  let aiClient;
  try {
    const resolved = await resolveAiClient({ userId, model: selectedModel });
    aiClient = resolved.client;
  } catch (err) {
    if (err instanceof BYOKRequiredError) {
      const { status, body } = byokErrorResponse(err);
      return { status, body: body as { error: string } };
    }
    throw err;
  }

  const messages: Array<Record<string, unknown>> = [
    // "developer" is the OpenAI-recommended role for the system-level prompt in
    // the responses API; legacy and third-party providers still use "system".
    { role: useCompatMode ? "system" : "developer", content: systemPrompt },
    // Replay prior turns verbatim. History is managed by the client and is
    // already sanitized at the request boundary.
    ...history.map((m) => ({
      role: m.role,
      content: m.content,
    })),
    {
      role: "user",
      content: (() => {
        let textPart = message;

        // Text attachments are inlined before the user's message as fenced
        // blocks so the AI can reference file content directly. The file name
        // is included to give the AI context about what the file represents.
        if (textAttachments.length > 0) {
          const quotedTexts = textAttachments
            .map((a) => {
              const decoded = Buffer.from(a.dataBase64, "base64").toString("utf-8");
              return `--- Attached file: ${a.name} ---\n${decoded}\n---`;
            })
            .join("\n\n");
          textPart = `${quotedTexts}\n\n${message}`;
        }

        // Vision attachments are passed as OpenAI content-parts (type:
        // "image_url") using the base64 data-URL form. This avoids storing
        // images on the server; the bytes go straight from the client to the
        // model provider.
        if (imageAttachments.length > 0) {
          const contentParts: Array<
            { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }
          > = [{ type: "text", text: textPart }];

          for (const img of imageAttachments) {
            contentParts.push({
              type: "image_url",
              image_url: { url: `data:${img.mimeType};base64,${img.dataBase64}` },
            });
          }

          return contentParts;
        }

        // No image attachments — return a plain string for maximum provider
        // compatibility (content-parts with only a text part work fine too, but
        // some providers do not yet support the array form).
        return textPart;
      })(),
    },
  ];

  return {
    ok: true,
    prepared: {
      systemPrompt,
      messages,
      selectedModel,
      useCompatMode,
      aiClient,
      message,
      relevantTerms,
      filterCliches,
      toneDisplay,
      genreDisplay,
      language,
      length,
      emojiInLyrics,
      useGenreWeighting,
      defaultInstrumental,
      body,
    },
  };
}
