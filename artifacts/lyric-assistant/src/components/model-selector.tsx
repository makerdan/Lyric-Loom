import { useMemo, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Lock, KeyRound } from "lucide-react";
import { MODEL_INDEX } from "@workspace/shared-config";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { fetchAvailableModels, type AvailableModel } from "@/lib/billing-client";
import { triggerPaywall } from "@/contexts/PaywallContext";
import { cn } from "@/lib/utils";

export interface ModelSelectorProps {
  value: string;
  onValueChange: (model: string) => void;
  triggerClassName?: string;
}

/* ------------------------------------------------------------------ */
/* Static fallback groups (shown while server data loads / on error)   */
/* ------------------------------------------------------------------ */

type StaticModel = { id: string; displayName: string };
type ModelGroup = { key: string; label: string; models: StaticModel[] };

// codegen:start
const STATIC_GROUPS: ModelGroup[] = [
  {
    key: "openai-gpt-4o",
    label: "OpenAI — GPT-4o",
    models: [
      { id: "gpt-4o", displayName: "GPT-4o" },
      { id: "gpt-4o-mini", displayName: "GPT-4o Mini" },
    ],
  },
  {
    key: "openai-gpt-4-1",
    label: "OpenAI — GPT-4.1",
    models: [
      { id: "gpt-4.1", displayName: "GPT-4.1" },
      { id: "gpt-4.1-mini", displayName: "GPT-4.1 Mini" },
      { id: "gpt-4.1-nano", displayName: "GPT-4.1 Nano" },
    ],
  },
  {
    key: "openai-reasoning",
    label: "OpenAI — Reasoning",
    models: [
      { id: "o3", displayName: "o3" },
      { id: "o3-mini", displayName: "o3 Mini" },
      { id: "o4-mini", displayName: "o4 Mini" },
    ],
  },
  {
    key: "moonshot",
    label: "Moonshot",
    models: [
      { id: "kimi-k2.5", displayName: "Kimi K2.5" },
      { id: "kimi-k2.6", displayName: "Kimi K2.6 (BYOK)" },
    ],
  },
  {
    key: "poe",
    label: "Poe",
    models: [
      { id: "Claude-Opus-4.7", displayName: "Claude Opus 4.7" },
      { id: "Claude-Opus-4.6", displayName: "Claude Opus 4.6" },
      { id: "Claude-Haiku-4.5", displayName: "Claude Haiku 4.5" },
      { id: "GPT-5.5-Pro", displayName: "GPT-5.5 Pro" },
      { id: "GPT-5.4", displayName: "GPT-5.4" },
      { id: "GPT-5.4-Mini", displayName: "GPT-5.4 Mini" },
      { id: "Gemini-3.1-Pro", displayName: "Gemini 3.1 Pro" },
      { id: "Gemma-4-31B", displayName: "Gemma 4 31B" },
      { id: "Kimi-K2.5", displayName: "Kimi K2.5 (Poe)" },
      { id: "MiMo-V2-Omni", displayName: "MiMo V2 Omni" },
      { id: "Qwen3.5-Flash", displayName: "Qwen 3.5 Flash" },
    ],
  },
  {
    key: "anthropic",
    label: "Anthropic",
    models: [
      { id: "claude-sonnet-4-5", displayName: "Claude Sonnet 4.5 (BYOK)" },
      { id: "claude-opus-4", displayName: "Claude Opus 4 (BYOK)" },
    ],
  },
  {
    key: "google-gemini",
    label: "Google Gemini",
    models: [
      { id: "gemini-2.5-pro", displayName: "Gemini 2.5 Pro (BYOK)" },
      { id: "gemini-2.5-flash", displayName: "Gemini 2.5 Flash (BYOK)" },
    ],
  },
  {
    key: "xai",
    label: "xAI",
    models: [{ id: "grok-4", displayName: "Grok 4 (BYOK)" }],
  },
  {
    key: "mistral",
    label: "Mistral",
    models: [{ id: "mistral-large-latest", displayName: "Mistral Large (BYOK)" }],
  },
  {
    key: "deepseek",
    label: "DeepSeek",
    models: [
      { id: "deepseek-chat", displayName: "DeepSeek V3 (BYOK)" },
      { id: "deepseek-reasoner", displayName: "DeepSeek R1 (BYOK)" },
    ],
  },
  {
    key: "groq",
    label: "Groq",
    models: [{ id: "llama-3.3-70b-versatile", displayName: "Llama 3.3 70B on Groq (BYOK)" }],
  },
  {
    key: "openrouter",
    label: "OpenRouter",
    models: [{ id: "openrouter/auto", displayName: "OpenRouter Auto (BYOK)" }],
  },
];
// codegen:end

export const STATIC_DISPLAY_NAMES = new Map<string, string>(
  STATIC_GROUPS.flatMap((g) => g.models.map((m) => [m.id, m.displayName])),
);

/**
 * Maps a raw model id to its human-readable display name.
 * Prefers the canonical MODEL_INDEX (shared-config, covers all known models),
 * then falls back to STATIC_DISPLAY_NAMES, then returns the raw id.
 */
export function getModelDisplayName(id: string): string {
  return MODEL_INDEX.get(id)?.displayName ?? STATIC_DISPLAY_NAMES.get(id) ?? id;
}

/* ------------------------------------------------------------------ */
/* Server-data group builder                                            */
/* ------------------------------------------------------------------ */

const OPENAI_GROUP: Record<string, string> = {
  "o4-mini": "OpenAI — Reasoning",
  o3: "OpenAI — Reasoning",
  "o3-mini": "OpenAI — Reasoning",
  "gpt-4.1": "OpenAI — GPT-4.1",
  "gpt-4.1-mini": "OpenAI — GPT-4.1",
  "gpt-4.1-nano": "OpenAI — GPT-4.1",
  "gpt-4o": "OpenAI — GPT-4o",
  "gpt-4o-mini": "OpenAI — GPT-4o",
};

const PROVIDER_LABEL: Record<string, string> = {
  moonshot: "Moonshot",
  poe: "Poe",
  anthropic: "Anthropic",
  google: "Google Gemini",
  xai: "xAI",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  groq: "Groq",
  openrouter: "OpenRouter",
};

function groupLabel(m: AvailableModel): string {
  if (m.provider === "openai") return OPENAI_GROUP[m.id] ?? "OpenAI";
  return PROVIDER_LABEL[m.provider] ?? m.provider;
}

function buildServerGroups(models: AvailableModel[]): ModelGroup[] {
  const map = new Map<string, StaticModel[]>();
  const order: string[] = [];
  for (const m of models) {
    const label = groupLabel(m);
    if (!map.has(label)) {
      map.set(label, []);
      order.push(label);
    }
    map.get(label)!.push({ id: m.id, displayName: m.displayName });
  }
  return order.map((label) => ({ key: label, label, models: map.get(label)! }));
}

/* ------------------------------------------------------------------ */
/* Badge                                                               */
/* ------------------------------------------------------------------ */

function ModelBadge({ model }: { model: AvailableModel }) {
  if (model.lockedReason === "plan") {
    return (
      <span className="ml-1 inline-flex items-center gap-0.5 text-[9px] px-1 py-0.5 rounded bg-muted text-muted-foreground font-medium shrink-0">
        <Lock className="w-2 h-2" />
        Locked
      </span>
    );
  }
  if (model.lockedReason === "byok") {
    return (
      <span className="ml-1 inline-flex items-center gap-0.5 text-[9px] px-1 py-0.5 rounded bg-amber-500/15 text-amber-400 font-medium shrink-0">
        <KeyRound className="w-2 h-2" />
        Add key
      </span>
    );
  }
  if (model.source === "byok") {
    return (
      <span className="ml-1 text-[9px] px-1 py-0.5 rounded bg-blue-500/15 text-blue-400 font-medium shrink-0">
        Your key
      </span>
    );
  }
  return (
    <span className="ml-1 text-[9px] px-1 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-medium shrink-0">
      Included
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Tooltip text                                                         */
/* ------------------------------------------------------------------ */

function tooltipContent(m: AvailableModel): { text: string; hint?: string } | null {
  if (m.lockedReason === "plan") {
    return { text: "Requires a higher plan.", hint: "Click to view pricing →" };
  }
  if (m.lockedReason === "byok") {
    const label =
      PROVIDER_LABEL[m.provider] ?? m.provider.charAt(0).toUpperCase() + m.provider.slice(1);
    return {
      text: `Requires your ${label} API key.`,
      hint: "Click to go to Settings → Billing →",
    };
  }
  if (m.source === "byok") {
    return { text: "Active — using your own API key." };
  }
  return { text: "Included in your plan." };
}

/* ------------------------------------------------------------------ */
/* ModelSelector                                                        */
/* ------------------------------------------------------------------ */

export function ModelSelector({ value, onValueChange, triggerClassName }: ModelSelectorProps) {
  const [, navigate] = useLocation();

  const { data } = useQuery({
    queryKey: ["available-models"],
    queryFn: fetchAvailableModels,
    staleTime: 5 * 60 * 1000,
  });

  const modelDataMap = useMemo(() => new Map((data?.models ?? []).map((m) => [m.id, m])), [data]);

  const groups = useMemo(() => (data ? buildServerGroups(data.models) : STATIC_GROUPS), [data]);

  const displayNameFor = useCallback(
    (id: string) => modelDataMap.get(id)?.displayName ?? STATIC_DISPLAY_NAMES.get(id) ?? id,
    [modelDataMap],
  );

  const handleValueChange = useCallback(
    (modelId: string) => {
      const m = modelDataMap.get(modelId);
      if (m && !m.available) {
        if (m.lockedReason === "byok") {
          navigate("/settings");
          return;
        }
        if (m.lockedReason === "plan") {
          triggerPaywall({
            code: "model_not_allowed",
            message: `${m.displayName} requires a higher plan.`,
            feature: "chat",
            upgradeUrl: "/pricing",
          });
          return;
        }
      }
      onValueChange(modelId);
    },
    [modelDataMap, navigate, onValueChange],
  );

  return (
    <TooltipProvider delayDuration={500}>
      <Select value={value} onValueChange={handleValueChange}>
        <SelectTrigger className={triggerClassName}>
          <span className="truncate text-inherit">{displayNameFor(value)}</span>
        </SelectTrigger>
        <SelectContent className="max-h-[360px] overflow-y-auto">
          {groups.map((group) => (
            <SelectGroup key={group.key}>
              <SelectLabel className="text-[10px] font-mono uppercase tracking-wider px-2 py-1 underline">
                {group.label}
              </SelectLabel>
              {group.models.map((m) => {
                const serverModel = modelDataMap.get(m.id);
                const isLocked = serverModel != null && !serverModel.available;
                const tip = serverModel ? tooltipContent(serverModel) : null;

                return (
                  <SelectItem
                    key={m.id}
                    value={m.id}
                    className={cn(
                      "text-xs font-mono pr-2 focus:bg-accent",
                      isLocked && "opacity-60",
                    )}
                  >
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="flex items-center gap-1 w-full min-w-0 pointer-events-auto">
                          <span className="flex-1 min-w-0 truncate">{m.displayName}</span>
                          {serverModel && <ModelBadge model={serverModel} />}
                        </div>
                      </TooltipTrigger>
                      {tip && (
                        <TooltipContent
                          side="right"
                          sideOffset={8}
                          className="max-w-[200px] text-xs leading-snug"
                        >
                          <p>{tip.text}</p>
                          {tip.hint && <p className="mt-0.5 font-medium opacity-80">{tip.hint}</p>}
                        </TooltipContent>
                      )}
                    </Tooltip>
                  </SelectItem>
                );
              })}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </TooltipProvider>
  );
}
