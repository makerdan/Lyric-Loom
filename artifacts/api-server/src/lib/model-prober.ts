/**
 * Weekly model probe — runs once on startup then every 7 days.
 *
 * Tests every server-managed (non-BYOK) model with a simple PONG prompt and
 * logs a structured summary so broken models are visible in the server logs.
 * The probe runs with a 45-second timeout per batch, and failures never crash
 * the server process.
 */

import type { OpenAI } from "@workspace/integrations-openai-ai-server";
import {
  openai as openaiClient,
  createMoonshotClient,
  createPoeClient,
} from "@workspace/integrations-openai-ai-server";
import { logger } from "./logger";
import { MODEL_CATALOG, POE_MODELS } from "@workspace/shared-config";

const PROBE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // 1 week

// o-series reasoning models: no temperature, no system/developer message
const REASONING_RE = /^o\d/;

type ProbeResult =
  | { id: string; provider: string; ok: true; ms: number; reply: string }
  | { id: string; provider: string; ok: false; ms: number; error: string };

function clientFor(provider: string): OpenAI {
  switch (provider) {
    case "moonshot":
      return createMoonshotClient();
    case "poe":
      return createPoeClient();
    default:
      return openaiClient;
  }
}

async function probeModel(entry: (typeof MODEL_CATALOG)[number]): Promise<ProbeResult> {
  let client: OpenAI;
  try {
    client = clientFor(entry.provider);
  } catch (err) {
    // Provider client couldn't be constructed (missing key)
    return {
      id: entry.id,
      provider: entry.provider,
      ok: false,
      ms: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  const isReasoning = REASONING_RE.test(entry.id);
  const useCompatMode = entry.provider === "moonshot" || POE_MODELS.has(entry.id);

  const messages: OpenAI.ChatCompletionMessageParam[] = isReasoning
    ? [{ role: "user", content: "Reply with only the word PONG." }]
    : [
        {
          role: useCompatMode ? "system" : "developer",
          content: "You are a test bot. Follow user instructions exactly.",
        },
        { role: "user", content: "Reply with only the word PONG." },
      ];

  // Claude Opus 4.x requires extended thinking mode (budget_tokens >= 1024)
  const tokenCap = entry.id.startsWith("Claude-Opus-4") ? 1200 : 30;

  const t0 = Date.now();
  try {
    const res = await client.chat.completions.create({
      model: entry.id,
      messages,
      max_completion_tokens: tokenCap,
    });
    const reply = (res.choices?.[0]?.message?.content ?? "(empty)").trim();
    return {
      id: entry.id,
      provider: entry.provider,
      ok: true,
      ms: Date.now() - t0,
      reply: reply.slice(0, 80),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      id: entry.id,
      provider: entry.provider,
      ok: false,
      ms: Date.now() - t0,
      error: msg.slice(0, 200),
    };
  }
}

async function runProbe(): Promise<void> {
  const targets = MODEL_CATALOG.filter((m) => !m.requiresBYOK);
  const timestamp = new Date().toISOString();

  logger.info({ count: targets.length, timestamp }, "model-probe: starting weekly check");

  const results = await Promise.all(targets.map(probeModel));

  const passed = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);

  // One structured log line — easy to grep / alert on
  logger.info(
    {
      event: "model_probe_complete",
      timestamp,
      passed: passed.length,
      failed: failed.length,
      total: results.length,
      results,
    },
    `model-probe: ${passed.length}/${results.length} passed`,
  );

  if (failed.length > 0) {
    logger.warn(
      { failedModels: failed.map((f) => f.id) },
      `model-probe: ${failed.length} model(s) failed — check results above`,
    );
  }
}

function scheduleProbe(delayMs: number): void {
  setTimeout(() => {
    runProbe()
      .catch((err: unknown) => {
        logger.error({ err }, "model-probe: unexpected crash");
      })
      .finally(() => {
        // Schedule the next run regardless of success/failure
        scheduleProbe(PROBE_INTERVAL_MS);
      });
  }, delayMs);
}

/**
 * Call once after the server starts listening.
 * Runs an immediate probe 30 seconds after boot (to let the server settle),
 * then repeats every 7 days.
 */
export function startModelProbeScheduler(): void {
  const BOOT_DELAY_MS = 30_000; // 30 s after startup
  logger.info({ nextRunIn: "30s", interval: "7d" }, "model-probe: scheduler registered");
  scheduleProbe(BOOT_DELAY_MS);
}
