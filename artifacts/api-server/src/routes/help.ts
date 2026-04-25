import { Router } from "express";
import { db } from "@workspace/db";
import { knowledgeDocs } from "@workspace/db";
import { openai } from "@workspace/integrations-openai-ai-server";
import { SendHelpMessageBody } from "@workspace/api-zod";
import { sql, eq, or, and } from "drizzle-orm";
import { validateBody } from "../middleware/validate";
import { requireAuth } from "../middleware/requireAuth";
import { AI_MODEL } from "../lib/config";

const router = Router();

router.use(requireAuth);

router.post("/help", validateBody(SendHelpMessageBody), async (req, res) => {
  const { question, history } = req.body as {
    question: string;
    history: Array<{ role: "user" | "assistant"; content: string }>;
  };

  const searchQuery = question.trim().slice(0, 500);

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
          LIMIT 20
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
      : Promise.resolve(
          [] as Array<{ keyword: string; definition: string; category: string | null }>,
        ),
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
      : "";

  const systemPrompt = `You are a friendly, knowledgeable help assistant for Lyric Loom — an AI-powered music lyric generation app built for Suno AI.

Your job is to answer users' questions about how to use Lyric Loom and about music/Suno concepts. Be clear, helpful, and concise. Avoid technical jargon.

## App Features You Can Explain

### Studio Session
- Users describe a vibe, genre, mood, or lyrical theme in the text box
- The AI generates four things: a Song Title, Lyrics (with [Verse]/[Chorus] tags), Keyword Styles (for Suno's style field), and a Style Description (prose for Suno's description field)
- Users can edit any of the generated fields directly in the text boxes
- Each response can be copied to clipboard with the copy icon
- The session keeps a history of all interactions while the page is open
- Press Enter to generate, Shift+Enter for a new line

### Knowledge Base
- Users can upload plain text or Markdown files (.txt, .md) to teach the AI about Suno prompting styles
- System documents (marked Built-in) are provided by Lyric Loom and cannot be deleted
- User-uploaded documents can be toggled active/inactive — only active documents are used by the AI
- Inactive documents have their titles shown with a strikethrough
- Documents can be permanently deleted using the trash icon (user docs only)

### Music Terms
- A searchable library of musical keywords, genres, and styles the AI uses to build Suno prompts
- Users can search by keyword, genre, or description
- An Excel (.xlsx) file can be imported to bulk-add terms to the database
- Each term card shows the keyword, its category badge, and a definition

### Settings
- Users can update their display name shown in the sidebar
- Email notification preferences can be toggled

## Suno Knowledge Base Documents Available:
${knowledgeContext}

${termsContext ? `## Relevant Music Terms:\n${termsContext}` : ""}

Answer in plain, friendly language. Keep responses concise — 2-5 sentences for simple questions, a numbered list for multi-step how-tos. If you don't know something, say so honestly.`;

  try {
    const completion = await openai.chat.completions.create({
      model: AI_MODEL,
      messages: [
        { role: "developer", content: systemPrompt },
        ...history.map((m) => ({ role: m.role, content: m.content })),
        { role: "user", content: question },
      ],
      max_completion_tokens: 2000,
    });

    const answer =
      completion.choices[0]?.message?.content ?? "Sorry, I couldn't generate a response.";
    res.json({ answer });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "AI request failed";
    res.status(500).json({ error: msg });
  }
});

export default router;
