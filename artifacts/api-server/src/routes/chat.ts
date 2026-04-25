import { Router } from "express";
import { db } from "@workspace/db";
import { knowledgeDocs, terms } from "@workspace/db";
import { openai } from "@workspace/integrations-openai-ai-server";
import { SendChatMessageBody } from "@workspace/api-zod";
import { sql, eq, or, and } from "drizzle-orm";
import { validateBody } from "../middleware/validate";
import { parseAiResponse, AiParseError } from "../lib/parse-ai-response";
import { requireAuth } from "../middleware/requireAuth";

const router = Router();

router.use(requireAuth);

router.post("/chat", validateBody(SendChatMessageBody), async (req, res) => {
  const { message, history } = req.body as {
    message: string;
    history: Array<{ role: "user" | "assistant"; content: string }>;
  };

  const searchQuery = message.trim().slice(0, 500);

  const [allDocs, relevantTerms] = await Promise.all([
    db
      .select({ title: knowledgeDocs.title, content: knowledgeDocs.content })
      .from(knowledgeDocs)
      .where(
        and(
          eq(knowledgeDocs.isActive, true),
          or(eq(knowledgeDocs.isSystem, true), eq(knowledgeDocs.userId, req.userId)),
        ),
      ),
    searchQuery
      ? db
          .execute(
            sql`
          SELECT keyword, definition, category FROM terms
          WHERE to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,''))
                @@ websearch_to_tsquery('english', ${searchQuery})
          ORDER BY ts_rank(
            to_tsvector('english', coalesce(keyword,'') || ' ' || coalesce(definition,'')),
            websearch_to_tsquery('english', ${searchQuery})
          ) DESC
          LIMIT 40
        `,
          )
          .then((r) =>
            r.rows.map((t) => {
              const row = t as {
                keyword: string;
                definition: string;
                category: string | null;
              };
              return row;
            }),
          )
      : db
          .select({
            keyword: terms.keyword,
            definition: terms.definition,
            category: terms.category,
          })
          .from(terms)
          .limit(20),
  ]);

  const knowledgeContext =
    allDocs.length > 0
      ? allDocs.map((d) => `=== ${d.title} ===\n${d.content}`).join("\n\n")
      : "No Suno knowledge documents have been uploaded yet.";

  const termsContext =
    relevantTerms.length > 0
      ? relevantTerms
          .map((t) => `- ${t.keyword}${t.category ? ` [${t.category}]` : ""}: ${t.definition}`)
          .join("\n")
      : "No relevant terms found for this query.";

  const systemPrompt = `You are an expert AI music lyric assistant specializing in the Suno AI music platform.
Your job is to help users create complete, ready-to-use song packages for Suno.

You have access to the following Suno knowledge base documents:
${knowledgeContext}

Relevant music terms and styles from the database:
${termsContext}

You MUST respond with a JSON object containing EXACTLY these four fields (no more, no less):
{
  "songTitle": "...",
  "lyrics": "...",
  "keywordStyles": "...",
  "styleDescription": "..."
}

Rules:
- "songTitle": creative, fitting song title (non-empty string)
- "lyrics": complete lyrics using [Verse], [Chorus], [Bridge] etc. section tags (non-empty string)
- "keywordStyles": comma-separated Suno style keywords, e.g. "indie rock, dreamy, reverb, female vocals" (non-empty string)
- "styleDescription": 1-3 sentence prose description of musical style, mood, instruments, production (non-empty string)

Ground your response in the knowledge base documents and use the provided terms vocabulary.
Always return valid JSON. Include ALL four fields. Do not include any text outside the JSON.`;

  let raw: string;
  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        ...history.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        { role: "user", content: message },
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
    res.json(output);
  } catch (err) {
    if (err instanceof AiParseError) {
      res.status(500).json({ error: err.message });
    } else {
      res.status(500).json({ error: "Failed to parse AI response" });
    }
  }
});

export default router;
