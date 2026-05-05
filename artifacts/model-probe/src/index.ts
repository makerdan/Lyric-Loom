import OpenAI from "openai";
import { MODEL_CATALOG, POE_MODELS } from "@workspace/shared-config";

// ── Provider clients ─────────────────────────────────────────────────────────

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

const openaiClient = new OpenAI({
  apiKey: requireEnv("AI_INTEGRATIONS_OPENAI_API_KEY"),
  baseURL: requireEnv("AI_INTEGRATIONS_OPENAI_BASE_URL"),
});

const moonshotClient = new OpenAI({
  apiKey: requireEnv("MOONSHOT_API_KEY"),
  baseURL: "https://api.moonshot.ai/v1",
});

const poeClient = new OpenAI({
  apiKey: requireEnv("POE_API_KEY"),
  baseURL: "https://api.poe.com/v1",
});

function clientFor(provider: string): OpenAI {
  switch (provider) {
    case "moonshot":
      return moonshotClient;
    case "poe":
      return poeClient;
    default:
      return openaiClient;
  }
}

// ── Probe logic ──────────────────────────────────────────────────────────────

// o-series reasoning models cannot accept `temperature` and require
// no system/developer message — detect by id prefix.
const REASONING_RE = /^o\d/;

type ProbeResult =
  | { id: string; provider: string; ok: true; ms: number; reply: string }
  | { id: string; provider: string; ok: false; ms: number; error: string };

async function probeModel(entry: (typeof MODEL_CATALOG)[number]): Promise<ProbeResult> {
  const client = clientFor(entry.provider);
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

  // Claude Opus 4.6 requires extended thinking mode which needs at least
  // 1024 thinking budget tokens — give it enough headroom.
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
      reply: reply.slice(0, 60),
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

// ── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const targets = MODEL_CATALOG.filter((m) => !m.requiresBYOK);
  const timestamp = new Date().toISOString();

  console.log(`\n=== Weekly Model Probe — ${timestamp} ===`);
  console.log(`Checking ${targets.length} server-managed model(s)…\n`);

  const results = await Promise.all(targets.map(probeModel));

  const passed = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);

  // Structured JSON line — easy to grep in deployment logs
  console.log(
    JSON.stringify({
      event: "model_probe_complete",
      timestamp,
      passed: passed.length,
      failed: failed.length,
      total: results.length,
      results,
    }),
  );

  // Human-readable table
  console.log("\n--- Per-model results ---");
  let lastProvider = "";
  for (const r of results) {
    if (r.provider !== lastProvider) {
      console.log(`\n[${r.provider.toUpperCase()}]`);
      lastProvider = r.provider;
    }
    const icon = r.ok ? "✅" : "❌";
    const detail = r.ok ? `"${r.reply}"` : r.error;
    console.log(`  ${icon} ${r.id.padEnd(22)} ${String(r.ms).padStart(5)} ms  ${detail}`);
  }

  console.log(`\n=== Summary: ${passed.length}/${results.length} passed ===`);

  if (failed.length > 0) {
    console.error(`\nFAILED (${failed.length}):`);
    for (const f of failed) {
      if (!f.ok) console.error(`  - ${f.id} [${f.provider}]: ${f.error}`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Probe script crashed:", err);
  process.exit(1);
});
