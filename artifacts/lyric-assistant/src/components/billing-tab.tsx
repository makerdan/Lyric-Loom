import { useEffect, useState, useCallback } from "react";
import { Link } from "wouter";
import { Loader2, Sparkles, ExternalLink, CreditCard, Package, Key, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  fetchBillingMe,
  openBillingPortal,
  startAddOnCheckout,
  cancelSubscription,
  saveByokKey,
  deleteByokKey,
  BYOK_PROVIDERS,
  type ByokProvider,
  type BillingMe,
} from "@/lib/billing-client";
import { cn } from "@/lib/utils";

const COUNTER_LABELS: Record<string, string> = {
  lyric_generation: "Lyric generations",
  cover_art: "Cover art images",
  kb_storage_mb: "Knowledge Base storage (MB)",
  deep_pass: "Deep-pass evolves",
  variant_forge_run: "Variant Forge runs",
  rhymesmith: "RhymeSmith requests",
  deconstructor: "Deconstructor requests",
  style_discovery: "Style Discovery requests",
  help: "Help assistant messages",
};

const PRIMARY_COUNTERS = ["lyric_generation", "cover_art", "kb_storage_mb"];

const ADDON_PACKS = [
  { id: "generation_pack", label: "Generation Pack — +50 generations", price: 7 },
  { id: "cover_art_pack", label: "Cover Art Pack — +25 images", price: 5 },
];

export function BillingTab() {
  const { toast } = useToast();
  const [data, setData] = useState<BillingMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const me = await fetchBillingMe();
      setData(me);
    } catch (err) {
      toast({
        title: "Couldn't load billing",
        description: String(err instanceof Error ? err.message : err),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    reload();
  }, [reload]);

  async function handlePortal() {
    setBusy("portal");
    try {
      const { url } = await openBillingPortal();
      window.location.href = url;
    } catch (err) {
      toast({
        title: "Couldn't open portal",
        description: String(err instanceof Error ? err.message : err),
        variant: "destructive",
      });
      setBusy(null);
    }
  }

  const [byokProvider, setByokProvider] = useState<ByokProvider>("openai");
  const [byokInput, setByokInput] = useState("");

  async function handleCancel() {
    if (
      !window.confirm(
        "Cancel your subscription? You'll keep full access until the end of the current billing period.",
      )
    ) {
      return;
    }
    setBusy("cancel");
    try {
      await cancelSubscription();
      await reload();
      toast({
        title: "Subscription cancelled",
        description: "You'll keep your plan until the end of the current period.",
      });
    } catch (err) {
      toast({
        title: "Couldn't cancel",
        description: String(err instanceof Error ? err.message : err),
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveByok() {
    const trimmed = byokInput.trim();
    if (trimmed.length < 8) {
      toast({
        title: "Key looks too short",
        description: "Paste the full API key from your provider.",
        variant: "destructive",
      });
      return;
    }
    setBusy("byok-save");
    try {
      await saveByokKey({ provider: byokProvider, apiKey: trimmed });
      setByokInput("");
      await reload();
      toast({
        title: "API key saved",
        description: "BYOK discount applied where eligible.",
      });
    } catch (err) {
      toast({
        title: "Couldn't save key",
        description: String(err instanceof Error ? err.message : err),
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleDeleteByok(provider: string) {
    setBusy(`byok-${provider}`);
    try {
      await deleteByokKey(provider as ByokProvider);
      await reload();
      toast({ title: "Key removed" });
    } catch (err) {
      toast({
        title: "Couldn't remove key",
        description: String(err instanceof Error ? err.message : err),
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleAddon(packId: string) {
    setBusy(packId);
    try {
      const { url } = await startAddOnCheckout(packId);
      window.location.href = url;
    } catch (err) {
      toast({
        title: "Add-on checkout unavailable",
        description: String(err instanceof Error ? err.message : err),
        variant: "destructive",
      });
      setBusy(null);
    }
  }

  if (loading || !data) {
    return (
      <Card className="bg-card border-t-2 border-t-primary/60">
        <CardContent className="py-16 flex items-center justify-center text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading billing…
        </CardContent>
      </Card>
    );
  }

  const tier = data.tierConfig;
  const renewal = data.currentPeriodEnd ? new Date(data.currentPeriodEnd) : null;

  return (
    <div className="space-y-6">
      <Card className="bg-card border-t-2 border-t-primary/60">
        <CardHeader>
          <div className="flex items-start justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-primary" />
                Current plan: {tier.name}
              </CardTitle>
              <CardDescription>{tier.tagline}</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {data.tier !== "free" ? (
                <Badge variant="outline" className="border-primary/40 text-primary">
                  {data.status}
                  {data.cancelAtPeriodEnd ? " (cancels at period end)" : ""}
                </Badge>
              ) : null}
              {data.byokDiscount ? (
                <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/40">
                  BYOK discount
                </Badge>
              ) : null}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {renewal ? (
            <p className="text-sm text-muted-foreground">
              {data.cancelAtPeriodEnd ? "Plan ends on " : "Next renewal "}
              <span className="font-medium text-foreground">
                {renewal.toLocaleDateString(undefined, {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
              </span>
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {data.tier === "free" ? (
              <Button asChild>
                <Link href="/pricing">
                  <Sparkles className="w-4 h-4 mr-1" /> Upgrade
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="outline">
                  <Link href="/pricing">Change plan</Link>
                </Button>
                <Button
                  onClick={handlePortal}
                  disabled={busy === "portal" || !data.hasStripeCustomer}
                >
                  {busy === "portal" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <ExternalLink className="w-4 h-4 mr-1" /> Manage in Stripe
                    </>
                  )}
                </Button>
                {!data.cancelAtPeriodEnd ? (
                  <Button
                    variant="ghost"
                    onClick={handleCancel}
                    disabled={busy === "cancel" || !data.hasStripeCustomer}
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    {busy === "cancel" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      "Cancel subscription"
                    )}
                  </Button>
                ) : (
                  <span className="text-sm text-amber-400 self-center px-2">
                    Cancels at period end
                  </span>
                )}
              </>
            )}
          </div>
          {!data.stripeConfigured ? (
            <p className="text-xs text-amber-400">
              Stripe isn&apos;t configured yet — checkout buttons will be available once the
              integration is connected.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card className="bg-card border-t-2 border-t-primary/60">
        <CardHeader>
          <CardTitle>Usage this month</CardTitle>
          <CardDescription>Period {data.periodKey} (UTC). Resets on the 1st.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {PRIMARY_COUNTERS.map((c) => {
            const limit = tier.quotas[c] ?? 0;
            const used = data.usage[c] ?? 0;
            const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
            const overflow = used > limit;
            return (
              <div key={c}>
                <div className="flex items-baseline justify-between text-sm mb-1.5">
                  <span className="text-muted-foreground">{COUNTER_LABELS[c] ?? c}</span>
                  <span className={cn("font-medium", overflow && "text-amber-400")}>
                    {used} / {limit}
                  </span>
                </div>
                <Progress value={pct} className={overflow ? "[&>div]:bg-amber-400" : ""} />
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card className="bg-card border-t-2 border-t-primary/60">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Package className="w-5 h-5 text-primary" /> Add-on packs
          </CardTitle>
          <CardDescription>
            One-time top-ups that burn down before your monthly quota.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.addOns.length > 0 ? (
            <div className="space-y-2">
              <div className="text-sm font-medium">Active credits</div>
              <ul className="text-sm text-muted-foreground space-y-1">
                {data.addOns.map((c, i) => (
                  <li key={i} className="flex items-center justify-between">
                    <span>{COUNTER_LABELS[c.creditType] ?? c.creditType}</span>
                    <span className="text-foreground font-medium">
                      {c.remaining} / {c.granted} remaining
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No active add-on credits.</p>
          )}
          <div className="flex flex-wrap gap-2 pt-2 border-t border-border/40">
            {ADDON_PACKS.map((pack) => (
              <Button
                key={pack.id}
                variant="outline"
                size="sm"
                onClick={() => handleAddon(pack.id)}
                disabled={busy === pack.id || data.tier === "free"}
                title={
                  data.tier === "free" ? "Upgrade to Creator or Pro to buy add-on packs" : undefined
                }
              >
                {busy === pack.id ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                {pack.label} — ${pack.price}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="bg-card border-t-2 border-t-primary/60">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Key className="w-5 h-5 text-primary" /> Bring your own API key
          </CardTitle>
          <CardDescription>
            Save your own provider key to get the BYOK discount on Creator (−$3/mo) or Pro (−$8/mo).
            Keys are validated, then stored encrypted at rest.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.byok.length > 0 ? (
            <ul className="space-y-2">
              {data.byok.map((k) => (
                <li
                  key={k.provider}
                  className="flex items-center justify-between rounded-md border border-border/40 px-3 py-2"
                >
                  <div className="flex items-center gap-3 text-sm">
                    <Badge variant="outline" className="capitalize">
                      {k.provider}
                    </Badge>
                    <span className="font-mono text-muted-foreground">{k.keyHint}</span>
                    {k.validated ? (
                      <span className="text-xs text-emerald-400">validated</span>
                    ) : (
                      <span className="text-xs text-amber-400">unvalidated</span>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDeleteByok(k.provider)}
                    disabled={busy === `byok-${k.provider}`}
                  >
                    {busy === `byok-${k.provider}` ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Trash2 className="w-4 h-4" />
                    )}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No keys saved.</p>
          )}

          <div className="grid sm:grid-cols-[140px_1fr_auto] gap-2 items-end pt-2 border-t border-border/40">
            <div className="space-y-1">
              <Label htmlFor="byok-provider" className="text-xs">
                Provider
              </Label>
              <Select
                value={byokProvider}
                onValueChange={(v) => setByokProvider(v as ByokProvider)}
              >
                <SelectTrigger id="byok-provider">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BYOK_PROVIDERS.map((p) => (
                    <SelectItem key={p} value={p} className="capitalize">
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="byok-key" className="text-xs">
                API key
              </Label>
              <Input
                id="byok-key"
                type="password"
                value={byokInput}
                onChange={(e) => setByokInput(e.target.value)}
                placeholder="sk-…"
                autoComplete="off"
              />
            </div>
            <Button
              onClick={handleSaveByok}
              disabled={busy === "byok-save" || byokInput.trim().length < 8}
            >
              {busy === "byok-save" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "Save & validate"
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
