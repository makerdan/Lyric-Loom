import { useMemo, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Lock, KeyRound } from "lucide-react";
import { OPENAI_SUB_GROUP } from "@workspace/shared-config";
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
import {
  STATIC_GROUPS,
  STATIC_DISPLAY_NAMES,
  type StaticModel,
  type ModelGroup,
} from "@/lib/static-model-data";

export interface ModelSelectorProps {
  value: string;
  onValueChange: (model: string) => void;
  triggerClassName?: string;
}

/* ------------------------------------------------------------------ */
/* Server-data group builder                                            */
/* ------------------------------------------------------------------ */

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
  if (m.provider === "openai") return OPENAI_SUB_GROUP[m.id] ?? "OpenAI";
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
