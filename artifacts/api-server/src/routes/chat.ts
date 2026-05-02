import { Router } from "express";
import { db } from "@workspace/db";
import { knowledgeDocs, userSettings, generationRecords } from "@workspace/db";
import {
  openai,
  createMoonshotClient,
  createPoeClient,
} from "@workspace/integrations-openai-ai-server";
import { KIMI_MODELS, POE_MODELS, VISION_MODELS } from "@workspace/shared-config";
import { SendChatMessageBody } from "@workspace/api-zod";
import { sql, eq, or, and } from "drizzle-orm";
import { validateBody } from "../middleware/validate";
import { parseAiResponse, AiParseError } from "../lib/parse-ai-response";
import { requireAuth } from "../middleware/requireAuth";
import { aiRateLimit } from "../middleware/aiRateLimit";
import { planGate } from "../middleware/planGate";
import { AI_MODEL, AllowedModel, getTokenCap } from "../lib/config";
import { refineLyrics } from "../lib/refine-lyrics";
import { logger } from "../lib/logger";
import { sanitizeUserInput } from "../lib/sanitize-input";

const router = Router();

router.use(requireAuth);

router.post(
  "/chat",
  aiRateLimit,
  validateBody(SendChatMessageBody),
  planGate({ feature: "chat", modelField: "model" }),
  async (req, res) => {
    const {
      message: rawMessage,
      history,
      model,
      tone: bodyTone,
      genre: bodyGenre,
      language: bodyLanguage,
      attachments,
      draftSessionId,
      songId: bodySongId,
      branchId: bodyBranchId,
      parentRecordId: bodyParentRecordId,
    } = req.body as {
      message: string;
      history: Array<{ role: "user" | "assistant"; content: string }>;
      model?: AllowedModel;
      tone?: string;
      genre?: string;
      language?: string;
      attachments?: Array<{ name: string; mimeType: string; dataBase64: string }>;
      draftSessionId?: string;
      songId?: number | null;
      branchId?: number | null;
      parentRecordId?: number | null;
    };

    const message = sanitizeUserInput(rawMessage);
    const searchQuery = message.trim().slice(0, 500);

    // Build an OR-semantics tsquery: split on whitespace, strip non-alphanumeric
    // characters (prevents to_tsquery parse errors from hyphens etc.), deduplicate,
    // then join with " | " so ANY matching word returns a term.
    const orQuery = [
      ...new Set(
        searchQuery
          .split(/\s+/)
          .map((w) => w.replace(/[^a-zA-Z0-9]/g, ""))
          .filter(Boolean),
      ),
    ].join(" | ");

    const [allDocs, relevantTerms, [userPrefs]] = await Promise.all([
      db
        .select({ title: knowledgeDocs.title, content: knowledgeDocs.content })
        .from(knowledgeDocs)
        .where(
          and(
            eq(knowledgeDocs.isActive, true),
            or(eq(knowledgeDocs.isSystem, true), eq(knowledgeDocs.userId, req.userId)),
          ),
        ),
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
              -- Slot caps sum to exactly 100; NULL element_type routes to 'Other' via COALESCE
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
              -- Slot caps sum to exactly 100; NULL element_type routes to 'Other' via COALESCE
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
      db.select().from(userSettings).where(eq(userSettings.userId, req.userId)),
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
      detailed:
        "detailed and thorough — include more verses, bridges, and a full style description",
    };

    // defaultTone/defaultGenre are stored as comma-separated text in the DB.
    // Handle both comma-string (raw DB) and already-split values.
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

    // Session-level override (bodyTone/bodyGenre) is a single string; user prefs may be multiple.
    const toneDisplay = bodyTone
      ? (toneLabel[bodyTone] ?? bodyTone)
      : defaultTones.map((t) => toneLabel[t] ?? t).join(", ");
    const genreDisplay =
      bodyGenre ?? (defaultGenres.filter((g) => g !== "none").join(", ") || "hip-hop");

    const length = userPrefs?.responseLength ?? "medium";
    const language = bodyLanguage ?? userPrefs?.language ?? "English";
    const emojiInLyrics = userPrefs?.emojiInLyrics ?? "off";
    const useGenreWeighting = userPrefs?.genreWeighting ?? false;
    const filterCliches = userPrefs?.filterCliches ?? true;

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
When producing a complete song or when specifically requested, select style keywords from the knowledge base documents AND from the Relevant Music Terms listed above to capture the melody, vibe, style, tone, and emotional qualities of the composition. You MUST include at least 3 keywords verbatim (exact spelling, hyphens preserved) from the Relevant Music Terms section — select at minimum one each from the Mood, Vocal Elements, and Production or Style categories where those categories are present in the Relevant Music Terms. Implement a strict verification process to ensure all other keywords are actually present in one or more of the reference documents before including them. When uncertain if a keyword appears in the documents or terms list, default to verified alternatives.${useGenreWeighting ? "\n\nGENRE WEIGHTING: When genre blending is evident from the request (e.g. a fusion of two styles), express the primary genre as a Suno percentage-weighted blend using the documented syntax: Primary Genre (80%), Secondary Genre (20%). Place this weighted genre term at the very start of keywordStyles. Apply percentage weighting ONLY to genre-type keywords; all other keywords remain plain (no percentages)." : ""}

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

    const selectedModel = model ?? AI_MODEL;
    const isKimi = KIMI_MODELS.has(selectedModel);
    const isPoe = POE_MODELS.has(selectedModel);
    const supportsVision = VISION_MODELS.has(selectedModel);

    const imageAttachments = (attachments ?? []).filter((a) => a.mimeType.startsWith("image/"));
    const textAttachments = (attachments ?? []).filter(
      (a) => a.mimeType === "text/plain" || a.mimeType === "text/markdown",
    );

    if (imageAttachments.length > 0 && !supportsVision) {
      res.status(400).json({
        error: `The selected model (${selectedModel}) does not support image attachments. Please switch to a vision-capable model such as gpt-4o, gpt-4o-mini, gpt-4-turbo, o1, or o4-mini, or remove the image attachment.`,
      });
      return;
    }

    if (isKimi && !process.env.MOONSHOT_API_KEY) {
      res.status(500).json({
        error:
          "Kimi models require a Moonshot API key that isn't configured. Please switch to a different model.",
      });
      return;
    }

    if (isPoe && !process.env.POE_API_KEY) {
      res.status(400).json({
        error:
          "Poe models require a POE_API_KEY that isn't configured. Please add your Poe API key or switch to a different model.",
      });
      return;
    }

    const useCompatMode = isKimi || isPoe;
    const aiClient = isPoe ? createPoeClient() : isKimi ? createMoonshotClient() : openai;

    let raw: string;
    try {
      const completion = await aiClient.chat.completions.create({
        model: selectedModel,
        max_completion_tokens: getTokenCap(selectedModel, "chat"),
        ...(useCompatMode
          ? { response_format: { type: "json_object" } }
          : {
              response_format: {
                type: "json_schema",
                json_schema: {
                  name: "song_response",
                  strict: true,
                  schema: {
                    type: "object",
                    properties: {
                      songTitle: { type: "string" },
                      lyrics: { type: "string" },
                      keywordStyles: { type: "string" },
                      styleDescription: { type: "string" },
                      excludeStyles: { type: "string" },
                      alternativeTitles: {
                        type: "array",
                        items: { type: "string" },
                      },
                    },
                    required: [
                      "songTitle",
                      "lyrics",
                      "keywordStyles",
                      "styleDescription",
                      "excludeStyles",
                      "alternativeTitles",
                    ],
                    additionalProperties: false,
                  },
                },
              },
            }),
        messages: [
          { role: useCompatMode ? "system" : "developer", content: systemPrompt },
          ...history.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          {
            role: "user" as const,
            content: (() => {
              let textPart = message;

              if (textAttachments.length > 0) {
                const quotedTexts = textAttachments
                  .map((a) => {
                    const decoded = Buffer.from(a.dataBase64, "base64").toString("utf-8");
                    return `--- Attached file: ${a.name} ---\n${decoded}\n---`;
                  })
                  .join("\n\n");
                textPart = `${quotedTexts}\n\n${message}`;
              }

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

              return textPart;
            })(),
          },
        ],
      });
      raw = completion.choices[0]?.message?.content ?? "";
    } catch (err) {
      const msg = err instanceof Error ? err.message : "AI request failed";
      res.status(500).json({ error: msg });
      return;
    }

    try {
      const output = parseAiResponse(raw);

      if (output.lyrics && filterCliches) {
        const songContext = [
          genreDisplay ? `Genre: ${genreDisplay}` : null,
          toneDisplay ? `Tone: ${toneDisplay}` : null,
          output.styleDescription ? `Style: ${output.styleDescription.slice(0, 300)}` : null,
        ]
          .filter(Boolean)
          .join("\n");

        try {
          output.lyrics = await refineLyrics(output.lyrics, songContext, aiClient, selectedModel);
        } catch (refineErr) {
          logger.warn({ err: refineErr }, "refineLyrics failed — using original lyrics");
        }
      }

      const debugTerms = relevantTerms.map((t) => ({
        id: t.id,
        keyword: t.keyword,
        category: t.category,
        tier: t.tier,
        elementType: t.element_type,
      }));

      let generationRecordId: number | null = null;
      try {
        const [inserted] = await db
          .insert(generationRecords)
          .values({
            userId: req.userId,
            draftSessionId: draftSessionId ?? null,
            songId: bodySongId ?? null,
            branchId: bodyBranchId ?? null,
            snapshotId: null,
            parentRecordId: bodyParentRecordId ?? null,
            prompt: message,
            model: selectedModel,
            settings: {
              tone: toneDisplay,
              genre: genreDisplay,
              language,
              responseLength: length,
              emojiInLyrics,
              genreWeighting: useGenreWeighting,
              filterCliches,
              defaultInstrumental,
            },
            retrievedTerms: debugTerms,
            response: {
              songTitle: output.songTitle,
              lyrics: output.lyrics,
              keywordStyles: output.keywordStyles,
              styleDescription: output.styleDescription,
              excludeStyles: output.excludeStyles ?? "",
              alternativeTitles: output.alternativeTitles,
            },
          })
          .returning({ id: generationRecords.id });
        generationRecordId = inserted?.id ?? null;
      } catch (recErr) {
        logger.warn({ err: recErr }, "failed to persist generation_record — non-fatal");
      }

      res.json({ ...output, debugTerms, generationRecordId });
    } catch (err) {
      if (err instanceof AiParseError) {
        res.status(500).json({ error: err.message });
      } else {
        res.status(500).json({ error: "Failed to parse AI response" });
      }
    }
  },
);

export default router;
