import { Router } from "express";
import { db } from "@workspace/db";
import { knowledgeDocs, terms } from "@workspace/db";
import { openai } from "@workspace/integrations-openai-ai-server";
import { SendChatMessageBody } from "@workspace/api-zod";
import { ilike, or } from "drizzle-orm";

const router = Router();

router.post("/chat", async (req, res) => {
  const parsed = SendChatMessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { message, history } = parsed.data;

  const [allDocs, relevantTerms] = await Promise.all([
    db.select({ title: knowledgeDocs.title, content: knowledgeDocs.content }).from(knowledgeDocs),
    db
      .select({ keyword: terms.keyword, definition: terms.definition, category: terms.category })
      .from(terms)
      .where(or(ilike(terms.keyword, `%${message}%`), ilike(terms.definition, `%${message}%`)))
      .limit(40),
  ]);

  const knowledgeContext =
    allDocs.length > 0
      ? allDocs.map((d) => `=== ${d.title} ===\n${d.content}`).join("\n\n")
      : "No Suno knowledge documents have been uploaded yet. Use general Suno knowledge.";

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

When the user describes a song they want, you MUST respond with a JSON object containing exactly these four fields:
1. "songTitle" - A creative, fitting title for the song
2. "lyrics" - Complete song lyrics with proper structure (verse/chorus/bridge/etc.) using [Verse], [Chorus], [Bridge] tags
3. "keywordStyles" - A comma-separated list of style keywords optimized for Suno (e.g. "indie rock, dreamy, reverb, female vocals, 120 bpm")
4. "styleDescription" - A 1-3 sentence prose description of the musical style, mood, instruments, and production for Suno's style field

Ground your response in the knowledge base documents and use the provided terms vocabulary when relevant.
Always return valid JSON. Do not include any text outside the JSON object.`;

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        ...history.map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        })),
        { role: "user", content: message },
      ],
    });

    const raw = completion.choices[0]?.message?.content ?? "{}";
    let parsed2: {
      songTitle?: string;
      lyrics?: string;
      keywordStyles?: string;
      styleDescription?: string;
    };
    try {
      parsed2 = JSON.parse(raw) as typeof parsed2;
    } catch {
      res.status(500).json({ error: "AI returned invalid JSON" });
      return;
    }

    res.json({
      songTitle: parsed2.songTitle ?? "",
      lyrics: parsed2.lyrics ?? "",
      keywordStyles: parsed2.keywordStyles ?? "",
      styleDescription: parsed2.styleDescription ?? "",
    });
  } catch (err) {
    const message2 = err instanceof Error ? err.message : "AI request failed";
    res.status(500).json({ error: message2 });
  }
});

export default router;
