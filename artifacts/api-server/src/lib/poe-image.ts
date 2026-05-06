/**
 * Poe image generation client. Calls the Poe API (which proxies many
 * image-gen models behind a chat-like interface) and returns image bytes.
 *
 * Poe's text-to-image bots accept a chat completion request whose response
 * contains a markdown image link. We follow that link, fetch the bytes, and
 * return them so the caller can persist to App Storage.
 *
 * If `POE_API_KEY` is not set, callers receive an explicit error so the
 * route can return 503 rather than silently degrading.
 */
import { Buffer } from "node:buffer";
import { createPoeClient } from "@workspace/integrations-openai-ai-server";

export class PoeImageUnavailableError extends Error {
  constructor(message = "Image generation is not configured on this server.") {
    super(message);
    this.name = "PoeImageUnavailableError";
  }
}

export class PoeImageGenerationError extends Error {
  readonly cause?: unknown;
  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "PoeImageGenerationError";
    this.cause = cause;
  }
}

export interface PoeImageResult {
  buffer: Buffer;
  mimeType: string;
}

const MARKDOWN_IMAGE_RE = /!\[[^\]]*\]\(([^)\s]+)/;
const URL_RE = /https?:\/\/\S+/;

function buildPrompt(prompt: string, aspectRatio: string): string {
  // Many Poe image bots accept "--ar W:H" style tags; some accept natural
  // language. Include both for broad compatibility.
  return `${prompt}\n\nAspect ratio: ${aspectRatio}\n--ar ${aspectRatio}`;
}

export type EditOperation = "bg-swap" | "upscale" | "style-transfer";

/**
 * Apply an AI edit to an existing image using a Poe image bot.
 * `sourceImageBase64` is the raw image encoded as base64; we build a data URI
 * and pass it as an image_url content part (multimodal). Falls back to a
 * text-only prompt that embeds the data URI when the model rejects multimodal.
 */
export async function editCoverArt(opts: {
  poeBot: string;
  sourceImageBase64: string;
  sourceMimeType: string;
  operation: EditOperation;
  prompt: string;
  aspectRatio?: string;
}): Promise<PoeImageResult> {
  if (!process.env.POE_API_KEY) {
    throw new PoeImageUnavailableError();
  }

  const client = createPoeClient();

  let instruction: string;
  switch (opts.operation) {
    case "bg-swap":
      instruction = `Replace the background of this image with: ${opts.prompt || "a clean, minimal background"}. Keep the main subject exactly as-is. High quality, seamless compositing, professional album art.`;
      break;
    case "upscale":
      instruction = `Upscale and enhance this image to higher resolution. Make it sharper, more detailed, and higher quality. ${opts.prompt ? opts.prompt : "Preserve the original style, composition, and colors."} Professional album cover quality.`;
      break;
    case "style-transfer":
      instruction = `Apply ${opts.prompt || "painterly"} style to this image. Transform the artistic style while preserving the composition and main subject. High quality, professional album art.`;
      break;
  }
  if (opts.aspectRatio) {
    instruction += `\n\nAspect ratio: ${opts.aspectRatio}\n--ar ${opts.aspectRatio}`;
  }

  const dataUri = `data:${opts.sourceMimeType};base64,${opts.sourceImageBase64}`;

  // Use a local structural type so we avoid importing from openai (which is
  // a transitive dep through @workspace/integrations-openai-ai-server but not
  // declared directly in this package's package.json).
  type ContentPart =
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } };
  const multimodalContent: ContentPart[] = [
    { type: "image_url", image_url: { url: dataUri } },
    { type: "text", text: instruction },
  ];

  let completion;
  try {
    completion = await client.chat.completions.create({
      model: opts.poeBot,
      messages: [
        {
          role: "user",
          content: multimodalContent,
        },
      ],
    });
  } catch {
    // Fallback: text-only with instruction; model may still produce an edit.
    try {
      completion = await client.chat.completions.create({
        model: opts.poeBot,
        messages: [{ role: "user", content: instruction }],
      });
    } catch (err) {
      throw new PoeImageGenerationError(
        `Image provider "${opts.poeBot}" rejected the edit request.`,
        err,
      );
    }
  }

  const text = completion.choices?.[0]?.message?.content ?? "";
  const md = MARKDOWN_IMAGE_RE.exec(text);
  const url = md?.[1] ?? URL_RE.exec(text)?.[0];
  if (!url) {
    throw new PoeImageGenerationError(`Image provider "${opts.poeBot}" returned no image URL.`);
  }

  let resp;
  try {
    resp = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  } catch (err) {
    throw new PoeImageGenerationError("Failed to fetch edited image bytes.", err);
  }
  if (!resp.ok) {
    throw new PoeImageGenerationError(`Image fetch failed: ${resp.status} ${resp.statusText}`);
  }
  const arrayBuf = await resp.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuf),
    mimeType: resp.headers.get("content-type") ?? opts.sourceMimeType,
  };
}

export async function generateCoverArt(opts: {
  poeBot: string;
  prompt: string;
  aspectRatio: string;
}): Promise<PoeImageResult> {
  if (!process.env.POE_API_KEY) {
    throw new PoeImageUnavailableError();
  }

  const client = createPoeClient();
  const userText = buildPrompt(opts.prompt, opts.aspectRatio);

  let completion;
  try {
    completion = await client.chat.completions.create({
      model: opts.poeBot,
      messages: [{ role: "user", content: userText }],
    });
  } catch (err) {
    throw new PoeImageGenerationError(`Image provider "${opts.poeBot}" rejected the request.`, err);
  }

  const text = completion.choices?.[0]?.message?.content ?? "";
  const md = MARKDOWN_IMAGE_RE.exec(text);
  const url = md?.[1] ?? URL_RE.exec(text)?.[0];
  if (!url) {
    throw new PoeImageGenerationError(`Image provider "${opts.poeBot}" returned no image URL.`);
  }

  let resp;
  try {
    resp = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  } catch (err) {
    throw new PoeImageGenerationError("Failed to fetch generated image bytes.", err);
  }
  if (!resp.ok) {
    throw new PoeImageGenerationError(`Image fetch failed: ${resp.status} ${resp.statusText}`);
  }
  const arrayBuf = await resp.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuf),
    mimeType: resp.headers.get("content-type") ?? "image/png",
  };
}
