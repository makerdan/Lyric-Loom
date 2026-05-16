import { useEffect, useRef, useState, useCallback } from "react";
import { useUser } from "@clerk/react";
import { Link } from "wouter";
import {
  Loader2,
  Sparkles,
  ExternalLink,
  CreditCard,
  Package,
  Key,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Crown,
  X,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  validateByokKey,
  revalidateStoredByokKey,
  BYOK_PROVIDER_INFO,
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
  lyric_coach: "Lyric Coach rewrites",
};

const PRIMARY_COUNTERS = ["lyric_generation", "cover_art", "kb_storage_mb", "lyric_coach"];

const ADDON_PACKS = [
  { id: "generation_pack", label: "Generation Pack — +50 generations", price: 7 },
  { id: "cover_art_pack", label: "Cover Art Pack — +25 images", price: 5 },
];

function byokDismissalKey(userId: string) {
  return `byok-banner-dismissed:${userId}`;
}

function readDismissedProviders(userId: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(byokDismissalKey(userId)) ?? "[]") as string[];
  } catch {
    return [];
  }
}

function writeDismissedProviders(userId: string, ids: string[]) {
  try {
    localStorage.setItem(byokDismissalKey(userId), JSON.stringify(ids));
  } catch {
    /* storage unavailable — silently degrade to in-session only */
  }
}

function removeDismissedProvider(userId: string, provider: string) {
  const existing = readDismissedProviders(userId);
  const updated = existing.filter((id) => id !== provider);
  writeDismissedProviders(userId, updated);
}

export function BillingTab() {
  const { user } = useUser();
  const userId = user?.id ?? null;

  const { toast } = useToast();
  const [data, setData] = useState<BillingMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  // Provider id extracted from the URL hash on mount (e.g. "#byok-openai" → "openai").
  // Cleared when the user saves a key or dismisses the cue.
  const [highlightedProvider, setHighlightedProvider] = useState<string | null>(() => {
    const hash = window.location.hash;
    return hash.startsWith("#byok-") ? hash.slice(6) : null;
  });
  // Guard so the hash-scroll effect only processes the hash once — prevents
  // reload() calls (e.g. after re-test/delete) from re-highlighting a dismissed row.
  const hashHandledRef = useRef(false);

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

  // Hash-deep-link support: when the page loads with `#byok-<provider>`
  // (e.g. from the chat page's BYOK error card), wait until the BYOK rows
  // have rendered then scroll the matching row into view and apply the
  // persistent highlight cue. Auto-focuses the key input (no key saved) or
  // the Re-test button (saved key with validationError).
  // hashHandledRef ensures this runs only once — subsequent reload() calls
  // after re-test/delete won't rehydrate a dismissed highlight.
  useEffect(() => {
    if (loading || !data) return;
    if (hashHandledRef.current) return;
    const hash = window.location.hash;
    if (!hash.startsWith("#byok-")) return;
    hashHandledRef.current = true;
    const providerId = hash.slice(6);
    const id = hash.slice(1);
    setHighlightedProvider(providerId);
    // Defer past the layout flush so the row is mounted.
    const t = window.setTimeout(() => {
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      const providerData = data.byok.find((k) => k.provider === providerId);
      if (providerData?.validationError) {
        // Focus the Re-test button so keyboard users can act immediately.
        const retestBtn = el.querySelector<HTMLButtonElement>('[aria-label^="Re-test"]');
        retestBtn?.focus();
      } else if (!providerData) {
        // Focus the key input so the user can start typing right away.
        const input = el.querySelector<HTMLInputElement>('input[type="password"]');
        input?.focus();
      }
    }, 150);
    return () => window.clearTimeout(t);
  }, [loading, data]);

  // Strip the URL hash so a page refresh (or future navigation back) doesn't
  // re-trigger the deep-link highlight for a row the user has already addressed.
  function dismissHighlight() {
    setHighlightedProvider(null);
    if (window.location.hash.startsWith("#byok-")) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }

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

  // Amber banner: shown when any saved BYOK key has a validationError.
  // Manually dismissible; dismissal is persisted to localStorage (keyed by
  // userId + broken provider set) so it survives page reloads.
  // Re-shows automatically when a provider that wasn't in the dismissed set
  // becomes broken.
  const [bannerDismissed, setBannerDismissed] = useState(false);

  // Sync bannerDismissed with localStorage whenever data or userId changes.
  useEffect(() => {
    if (!data || !userId) return;
    const brokenIds = data.byok.filter((k) => k.validationError).map((k) => k.provider);
    if (brokenIds.length === 0) return; // banner won't show anyway
    const stored = readDismissedProviders(userId);
    if (brokenIds.every((id) => stored.includes(id))) {
      setBannerDismissed(true);
    } else {
      // A provider not in the dismissed set is now broken — re-show the banner.
      setBannerDismissed(false);
    }
  }, [data, userId]);

  function dismissBanner() {
    if (userId && data) {
      const brokenIds = data.byok.filter((k) => k.validationError).map((k) => k.provider);
      const existing = readDismissedProviders(userId);
      const merged = Array.from(new Set([...existing, ...brokenIds]));
      writeDismissedProviders(userId, merged);
    }
    setBannerDismissed(true);
  }

  // Per-provider input + most-recent dry-run state, keyed by provider id.
  const [byokInputs, setByokInputs] = useState<Record<string, string>>({});
  const [validateState, setValidateState] = useState<
    Record<string, { ok: boolean; reason?: string; models?: string[] } | undefined>
  >({});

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

  async function handleSaveByok(provider: ByokProvider) {
    const trimmed = (byokInputs[provider] ?? "").trim();
    if (trimmed.length < 8) {
      toast({
        title: "Key looks too short",
        description: "Paste the full API key from your provider.",
        variant: "destructive",
      });
      return;
    }
    setBusy(`byok-save-${provider}`);
    try {
      await saveByokKey({ provider, apiKey: trimmed });
      setByokInputs((s) => ({ ...s, [provider]: "" }));
      setValidateState((s) => ({ ...s, [provider]: undefined }));
      // Clear any stale dismissal so the banner re-shows if the newly saved
      // key turns out to be broken (e.g. wrong key pasted).
      if (userId) removeDismissedProvider(userId, provider);
      // Key saved — dismiss the deep-link highlight for this provider.
      if (highlightedProvider === provider) dismissHighlight();
      await reload();
      toast({ title: "API key saved", description: "BYOK discount applied where eligible." });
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

  async function handleValidateByok(provider: ByokProvider) {
    const trimmed = (byokInputs[provider] ?? "").trim();
    if (trimmed.length < 8) {
      toast({
        title: "Key looks too short",
        description: "Paste the full API key from your provider.",
        variant: "destructive",
      });
      return;
    }
    setBusy(`byok-validate-${provider}`);
    try {
      const result = await validateByokKey({ provider, apiKey: trimmed });
      setValidateState((s) => ({ ...s, [provider]: { ok: true, models: result.models } }));
      toast({
        title: "Key looks valid",
        description: result.models?.length
          ? `Unlocks ${result.models.length} model${result.models.length === 1 ? "" : "s"}.`
          : "You can save it now.",
      });
    } catch (err) {
      const reason = String(err instanceof Error ? err.message : err);
      setValidateState((s) => ({ ...s, [provider]: { ok: false, reason } }));
      toast({
        title: "Key didn't validate",
        description: reason,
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
      // Clear any stale dismissal so the banner re-shows if the key
      // later becomes broken again (e.g. user adds a new invalid key).
      if (userId) removeDismissedProvider(userId, provider);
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

  async function handleRetestByok(provider: ByokProvider) {
    setBusy(`byok-retest-${provider}`);
    try {
      const result = await revalidateStoredByokKey(provider);
      if (result.valid) {
        // Key is now healthy — clear the stale dismissal so the banner will
        // re-appear if the key becomes broken again in the future.
        if (userId) removeDismissedProvider(userId, provider);
        toast({ title: "Key is valid", description: "Your key passed re-validation." });
      } else {
        toast({
          title: "Key still invalid",
          description: result.error ?? "The provider rejected this key.",
          variant: "destructive",
        });
      }
    } catch (err) {
      toast({
        title: "Re-test failed",
        description: String(err instanceof Error ? err.message : err),
        variant: "destructive",
      });
    } finally {
      await reload();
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

  if (data.tier === "admin") {
    return (
      <div className="space-y-6">
        <Card className="bg-card border-t-2 border-t-primary/60">
          <CardHeader>
            <div className="flex items-start justify-between flex-wrap gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Crown className="w-5 h-5 text-primary" />
                  Admin plan
                </CardTitle>
                <CardDescription>Complimentary full access — $0 forever.</CardDescription>
              </div>
              <Badge className="bg-primary/15 text-primary border-primary/40">Admin</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <ul className="text-sm text-muted-foreground space-y-1.5">
              {data.tierConfig.highlights.map((h) => (
                <li key={h} className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                  {h}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    );
  }

  const tier = data.tierConfig;
  const renewal = data.currentPeriodEnd ? new Date(data.currentPeriodEnd) : null;
  const hasAnyBrokenKey = data.byok.some((k) => k.validationError);

  return (
    <div className="space-y-6">
      {hasAnyBrokenKey && !bannerDismissed && (
        <div
          role="alert"
          data-testid="byok-broken-banner"
          className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="flex-1">
            One of your API keys needs attention —{" "}
            <a
              href="#byok-keys"
              className="underline underline-offset-2 hover:text-amber-200"
              onClick={(e) => {
                e.preventDefault();
                document
                  .getElementById("byok-keys")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              scroll down to fix it
            </a>
            .
          </span>
          <button
            type="button"
            onClick={dismissBanner}
            aria-label="Dismiss API key warning"
            className="shrink-0 text-amber-400/60 hover:text-amber-300 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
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
            Extra credits that roll over month to month until spent — drawn after your included plan
            quota is used up.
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
          <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
            {ADDON_PACKS.map((pack) => (
              <Button
                key={pack.id}
                variant="outline"
                size="sm"
                className="h-auto flex-col items-start py-2 gap-0.5"
                onClick={() => handleAddon(pack.id)}
                disabled={busy === pack.id || data.tier === "free"}
                title={
                  data.tier === "free" ? "Upgrade to Creator or Pro to buy add-on packs" : undefined
                }
              >
                <span className="flex items-center gap-1.5">
                  {busy === pack.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  {pack.label} — ${pack.price}
                </span>
                <span className="text-[10px] font-normal text-primary/70">
                  ↻ Rolls over monthly
                </span>
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card id="byok-keys" className="bg-card border-t-2 border-t-primary/60 scroll-mt-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Key className="w-5 h-5 text-primary" /> Bring your own API key
          </CardTitle>
          <CardDescription>
            Save your own provider key to get the BYOK discount on Creator (−$3/mo) or Pro (−$8/mo).
            Keys are validated, then stored encrypted at rest.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ul className="space-y-2">
            {BYOK_PROVIDER_INFO.map((p) => {
              const saved = data.byok.find((k) => k.provider === p.id);
              const input = byokInputs[p.id] ?? "";
              const dry = validateState[p.id];
              const savingBusy = busy === `byok-save-${p.id}`;
              const validatingBusy = busy === `byok-validate-${p.id}`;
              const removingBusy = busy === `byok-${p.id}`;
              const retestBusy = busy === `byok-retest-${p.id}`;
              const isHighlighted = highlightedProvider === p.id;
              const hasBrokenKey = isHighlighted && saved?.validationError;
              const needsKey = isHighlighted && !saved;
              return (
                <li
                  key={p.id}
                  id={`byok-${p.id}`}
                  className={cn(
                    "rounded-md border px-3 py-2 space-y-2 scroll-mt-24 target:ring-2 target:ring-primary target:ring-offset-2 target:ring-offset-background transition-colors",
                    hasBrokenKey
                      ? "border-amber-500 bg-amber-500/5 ring-2 ring-amber-500/30"
                      : needsKey
                        ? "border-primary/50 bg-primary/5 ring-2 ring-primary/20"
                        : "border-border",
                  )}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-medium">{p.label}</span>
                      <a
                        href={p.keyUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-primary hover:underline inline-flex items-center gap-0.5"
                      >
                        Get key <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {needsKey && (
                        <Badge className="bg-primary/15 text-primary border-primary/40 gap-1 pr-1">
                          <Key className="w-3 h-3" /> Needs your key
                          <button
                            onClick={dismissHighlight}
                            aria-label="Dismiss highlight"
                            className="ml-0.5 rounded-sm opacity-70 hover:opacity-100 focus:outline-none focus:ring-1 focus:ring-primary"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </Badge>
                      )}
                      {hasBrokenKey && (
                        <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/40 gap-1 pr-1">
                          <AlertCircle className="w-3 h-3" /> Key needs attention
                          <button
                            onClick={dismissHighlight}
                            aria-label="Dismiss highlight"
                            className="ml-0.5 rounded-sm opacity-70 hover:opacity-100 focus:outline-none focus:ring-1 focus:ring-amber-400"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </Badge>
                      )}
                      {saved ? (
                        saved.validationError ? (
                          <Badge className="bg-red-500/15 text-red-400 border-red-500/40 gap-1">
                            <AlertCircle className="w-3 h-3" /> Invalid
                          </Badge>
                        ) : saved.validated ? (
                          <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/40 gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Valid
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/40 gap-1">
                            <AlertCircle className="w-3 h-3" /> Unvalidated
                          </Badge>
                        )
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">
                          Unset
                        </Badge>
                      )}
                    </div>
                  </div>

                  {saved ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-mono text-xs text-muted-foreground">
                          {saved.keyHint}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleRetestByok(p.id as ByokProvider)}
                            disabled={retestBusy || removingBusy}
                            aria-label={`Re-test ${p.label} key`}
                          >
                            {retestBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <ShieldCheck className="w-4 h-4 mr-1" /> Re-test
                              </>
                            )}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDeleteByok(p.id)}
                            disabled={removingBusy || retestBusy}
                            aria-label={`Remove ${p.label} key`}
                          >
                            {removingBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <Trash2 className="w-4 h-4 mr-1" /> Remove
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                      {saved.validationError ? (
                        <p className="text-xs text-red-400 flex items-start gap-1">
                          <AlertCircle className="w-3 h-3 mt-0.5 shrink-0" />
                          <span>
                            Key rejected by provider: {saved.validationError} — re-save a valid key
                            to restore access.
                          </span>
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="grid sm:grid-cols-[1fr_auto_auto] gap-2">
                        <Input
                          type="password"
                          value={input}
                          onChange={(e) => {
                            setByokInputs((s) => ({ ...s, [p.id]: e.target.value }));
                            setValidateState((s) => ({ ...s, [p.id]: undefined }));
                          }}
                          placeholder={p.placeholder}
                          autoComplete="off"
                          aria-label={`${p.label} API key`}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleValidateByok(p.id as ByokProvider)}
                          disabled={validatingBusy || input.trim().length < 8}
                        >
                          {validatingBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              <ShieldCheck className="w-4 h-4 mr-1" /> Validate
                            </>
                          )}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => handleSaveByok(p.id as ByokProvider)}
                          disabled={savingBusy || input.trim().length < 8}
                        >
                          {savingBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save"}
                        </Button>
                      </div>
                      {dry ? (
                        dry.ok ? (
                          <p className="text-xs text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            Key valid
                            {dry.models?.length ? ` — unlocks ${dry.models.length} model(s)` : ""}.
                            Click Save to store it.
                          </p>
                        ) : (
                          <p className="text-xs text-amber-400 flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" />
                            {dry.reason ?? "Validation failed."}
                          </p>
                        )
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
