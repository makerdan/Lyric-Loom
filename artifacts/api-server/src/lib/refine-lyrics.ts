import { openai, type OpenAI } from "@workspace/integrations-openai-ai-server";
import { AI_MODEL, getTokenCap } from "./config";

export const CLICHE_LIST: string[] = [
  "dance in the rain",
  "dance in the light",
  "dance through the pain",
  "feel the fire",
  "feel the flame",
  "set me free",
  "lost in your eyes",
  "lost in the moment",
  "burning inside",
  "burning desire",
  "burning bright",
  "shining bright",
  "shining through",
  "soul on fire",
  "fire inside",
  "light up the night",
  "light up the sky",
  "fly so high",
  "reach for the sky",
  "touch the sky",
  "break the chains",
  "break free",
  "rise above",
  "take flight",
  "spread my wings",
  "wings to fly",
  "chase the dream",
  "chasing dreams",
  "living the dream",
  "follow your heart",
  "straight from the heart",
  "deep in my heart",
  "heart is on fire",
  "heart and soul",
  "heart of gold",
  "made of gold",
  "worth more than gold",
  "never let go",
  "hold on tight",
  "stay strong",
  "be strong",
  "find my way",
  "losing my way",
  "see the light",
  "into the light",
  "out of the darkness",
  "through the darkness",
  "dawn of a new day",
  "new day rising",
  "brand new day",
  "everything will be okay",
  "it will be alright",
  "storm will pass",
  "after the storm",
  "every breath I take",
  "breathe you in",
  "breathe again",
  "scream and shout",
  "scream out loud",
  "stand tall",
  "standing strong",
  "unbreakable",
  "invincible",
  "shattered",
  "eternal",
  "ignite",
  "igniting",
  "ablaze",
  "surrender",
  "surrender to you",
  "melting away",
  "fade away",
  "slipping away",
  "washing over me",
  "drowning in",
  "drowning out",
  "swept away",
  "carry me away",
  "take me away",
  "run away",
  "fly away",
  "sail away",
  "drift away",
  "falling apart",
  "falling down",
  "rise and fall",
  "walls come down",
  "tear down the walls",
  "scars remain",
  "wear my scars",
];

const CLICHE_LIST_TEXT = CLICHE_LIST.join("\n- ");

export async function refineLyrics(
  lyrics: string,
  songContext: string,
  client?: OpenAI,
  modelOverride?: string,
): Promise<string> {
  const aiClient = client ?? openai;
  const model = modelOverride ?? AI_MODEL;

  const systemPrompt = `You are a professional lyric editor. Your only job is to remove clichéd words and phrases from song lyrics and replace them with fresh, original alternatives that feel like they were written by a skilled human songwriter.

SONG CONTEXT:
${songContext}

CLICHÉ REFERENCE LIST (watch for these words and phrases — exact matches AND close variants):
- ${CLICHE_LIST_TEXT}

RULES:
1. Scan every lyric line for words or phrases from the cliché list (including close variants and common derivatives).
2. For each cliché found, propose a replacement that:
   a. Preserves the original line's syllable count as closely as possible
   b. Fits the rhyme scheme of its stanza — if the line ends a rhyming pair, the new end-word must rhyme with the same partner line
   c. Matches the established tone, genre, and lyrical voice of the surrounding lyrics
   d. Sounds like a human songwriter wrote it — specific, concrete, and evocative rather than generic
3. If NO clichés are found, return the lyrics EXACTLY as given — no changes whatsoever.
4. Preserve EVERYTHING that is not a lyric line: bracket labels like [Verse 1], [Chorus], [Bridge], performance instruction lines like [hard rock melody, vibrato], and parenthetical background vocal cues like (echo). Do NOT touch any text inside brackets or parentheses.
5. Only rewrite text that is actual sung lyric content.
6. Return ONLY the final lyrics — no commentary, no explanations, no headers. Plain text only.`;

  const completion = await aiClient.chat.completions.create({
    model,
    max_completion_tokens: getTokenCap(model, "refine"),
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `Here are the lyrics to refine:\n\n${lyrics}`,
      },
    ],
  });

  const refined = completion.choices[0]?.message?.content?.trim() ?? "";
  return refined || lyrics;
}
